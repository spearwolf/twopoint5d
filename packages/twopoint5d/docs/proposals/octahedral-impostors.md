# Proposal: octahedral impostors — a 3D object as one sprite, cut to its content

Status: **specified** — nothing is built; the spike of phase 0 (§7) has run, and §4 states what it
found. It replaces the verdict "octahedral impostors: not
recommended" of [`sprite-and-texture-roadmap.md`](sprite-and-texture-roadmap.md) §5; §2.5 says what
changed.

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

Measures of success, each checked in the phase that builds it (§7):

- A forest of 10 000 sprites of one object is one draw call, uploads nothing per frame, and
  allocates nothing per frame.
- The rasterized area is at most 0.55 of the square of the view, averaged over all directions, for
  the palm of the demo.
- Under a camera that circles at constant height no sprite pops: between two frames of the orbit the
  picture changes by at most twice the median change. The mesh itself reaches 1.3 times (§4.4).
- WebGPU and WebGL 2 draw the same picture, within the tolerance the browser tests use.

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
each one up where its own ray meets that plane, so the three pictures agree about where the trunk
stands. The lookup is a projective map of the quad, so it is carried as a homogeneous `vec3` per
picture, linear in the vertex and exact after the division in the fragment (§4.2).

That is right for what lies in the plane. A frond that reaches out of it stands at a different place
in each picture, no picture alone carries more than half of the weight, and the alpha test cuts the
frond off. So the blend needs the depth the sheet carries: it says where the ray meets the object,
and all three pictures are read there (§4.4). Without it, thin parts are missing and pop in and
out.

### 2.3 The cut: a strip of eight bands

The quad is cut into eight horizontal bands. Each of the nine lines between them has a height, a
left and a right end, chosen so that the strip covers every pixel with content and as little else as
possible.

Measured on a synthetic palm (91 520 points: a leaning trunk and 18 arched fronds; 12 × 12 views;
content grown by one texel of a 64 × 64 raster per view), as a share of the square of the view:

| shape | vertices | horizon to 15° | 15–35° | 35–60° | above 60° | mean |
| --- | --- | --- | --- | --- | --- | --- |
| the square | 4 | 1 | 1 | 1 | 1 | 1 |
| the tight rectangle | 4 | 0.66 | 0.69 | 0.68 | 0.68 | 0.68 |
| separate rectangles, 8 | 32 | 0.38 | 0.46 | 0.51 | 0.55 | 0.46 |
| strip, 4 bands | 10 | 0.46 | 0.51 | 0.55 | 0.57 | 0.51 |
| **strip, 8 bands** | **18** | **0.41** | **0.48** | **0.52** | **0.55** | **0.48** |
| strip, 16 bands | 34 | 0.39 | 0.46 | 0.51 | 0.54 | 0.46 |
| the content itself, the bound | — | 0.28 | 0.36 | 0.43 | 0.47 | 0.37 |

The figures are of a model, not of the art of the demo; phase B measures that (§7).

**A strip, not separate rectangles.** Rectangles of different width meet in T-junctions: a corner of
one lies on the edge of the next, the two edges are rounded apart on a turned quad, and single
pixels of sky show through the trunk. The strip shares both vertices of every line, so it is
watertight and no pixel is drawn twice. It costs 0.02 of the square and saves 14 vertices. It is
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
shapes cover all the content. The threshold is a constant, 32 px to start with, and phase B sets it
by measurement.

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

export class ImpostorSheet {
  readonly views: number;
  readonly cellSize: number;
  /** The bounding sphere of the object, in the space of the object. */
  readonly center: Readonly<Vector3>;
  readonly radius: number;
  /** What `new FeatureSprites(ImpostorSpriteKind, …)` takes: textures, uniforms and `alphaTest: 0.5`. */
  readonly options: ImpostorSpriteOptions;
  dispose(): void;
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
- The object is read as it stands, off the scene: the caller's object, its parent and its materials
  are not touched. A `SkinnedMesh` is refused: its clones would all follow the one skeleton. Bake
  its pose into a geometry first.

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
| `ImpostorHull` | `frameStage` at the new band `FrameOrder.Hull` (200), texture `impostorHull`; `local` at `LocalOrder.Slice` | reads the cut, and moves the lines of the base to it |
| `ImpostorSurface` | `frameStage` at the new band `FrameOrder.Surface` (300), texture `impostorSurface` | where the three pictures are read, corrected by the depth; the normal |
| `ImpostorPlacement` | `placement` | lays the quad across the direction of the view |
| `ImpostorColor` | `colorSource`, texture `impostorColor` | the three samples of the colour |
| `ImpostorLight` | `color` at the new band `ColorOrder.Light` (120) | the light on the normal |

Each texture belongs to one feature, and what several of them need travels in the frame, as
`SpriteFrameNodes.impostor`. A feature whose texture is unset drops out: without `impostorHull` the
sprite is the full square, without `impostorSurface` it is blended without depth and stays unlit.

A kind of one's own lists these and adds `Tint`, `Fade`, `Flash`, `Visible` or a mesh stage that
sways. `ImpostorHull` refuses, through its `checkKind`, a base other than the strip, and every
feature that would pull the quad away from its pictures: `QuadSize`, `Shear`, `Rotation`, `Anchor`,
`Flip`, `NineSlice`.

### 3.3 `impostorLight()`

Uniforms: `impostorSun` (homogeneous, as `shadowLight`; `lightOf()` binds it), `impostorSunColor`,
`impostorSkyColor`, `impostorGroundColor`. `ImpostorLight` is a lambert sun over a sky and ground
ambient. `impostorLight({shade})` takes a function `(albedo, normal, towardsSun) => Node<'vec3'>` in
its place, for a look of one's own, which the page can give its meshes too.

### 3.4 `ImpostorShadowPass`

`ShadowPass` turns each sprite to the light but keeps the frame the camera sees, so the shadow of an
impostor would change its outline as the camera moves. `ImpostorShadowPass` leaves out
`ImpostorView` and brings `ImpostorLightView`, the same feature asked from the light, then
`PlanarShadow` and `ShadowMask` as they are. Hull, placement and colour follow the frame and need no
change. `ShadowPass` refuses a kind with `ImpostorPlacement` and names this pass;
`BillboardReflectionPass` refuses it as well and names `ReflectionPass`.

### 3.5 `FrameHull` — the cut for ordinary sprites

```ts
const frameHulls = bakeFrameHulls(table, image);
const Bush = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [InstancePosition, axisBillboardPlacement(), QuadSize, TableFrame, FrameHull, TextureColor],
});
```

One cut per entry of a `FrameTable`, worked out by the code of §4.3 from the alpha of the image,
looked up by the index `TableFrame` has anyway. It also serves blended sprites, since the strip
covers no pixel twice. `TableFrame` hands its index on in `SpriteFrameNodes` for it. `FrameHull` is
a local and a uv stage: `TextureColor` samples by the uv, which has to move along with the vertex.
The cut is measured on the untrimmed sprite, so on a trimmed frame the uv stage takes the margins
out again.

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
   and y.
3. Copy both textures with `copyTextureToTexture()` into the target of the sheet, which has neither
   multisampling nor a depth buffer, and makes the mipmaps on the copy. Then dispose the working
   target.
4. Read the alpha of the colour texture back and work out the cuts (§4.3), which go into a
   `DataTexture`. The rows come from the top under WebGPU and from the bottom under WebGL 2.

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

| `views` × `cellSize` | sheet | colour and surface, with mipmaps |
| --- | --- | --- |
| **12 × 128** (default) | 1536² | 25 MB |
| 16 × 128 | 2048² | 45 MB |
| 12 × 256 | 3072² | 101 MB |

A sheet larger than the limit of the device is refused before anything is drawn.

### 4.2 The vertex shader

`ImpostorView` is the frame slot, because the frame is the one thing the vertex and the fragment
graph share. `SpriteFrameNodes` gains an optional `impostor` with the nodes the other features read:

```
toEye    = R_y(−yaw) · (eye − (position + scale · R_y(yaw) · center))      eye: the camera, or the light of the pass
cell     = encode(toEye) → cell (i, j), upper or lower triangle, three weights
quad     = right, up across toEye, with up towards +Y                      the basis every picture was taken with
level    = log2(cellSize / height of the sprite in pixels), clamped        one mip level for the whole sprite
line     = textureLoad(impostorHull, (row of the vertex, triangle))        height, left, right
view k   = homogeneous point of the vertex on the plane of picture k       for k = 1, 2, 3
```

With `P` the vertex and `C` the eye, both from the centre of the object, and `n` the direction of a
picture, the point in its plane is `C · w − dot(C, n) · (P − C)` over `w = dot(P − C, n)`. Both are
linear in `P`, so the varying is exact. An orthographic camera has a direction in place of `C` and
`w = 1`.

A point may lie outside its picture although the cut lets it through, since the cut covers three. It
is clamped to the margin of the cell, or it would read the neighbour.

Cells, weights, level, eye and yaw are the same for the whole sprite and travel `flat`. The three
points and the vertex itself, which the fragment needs for its ray, are interpolated.

### 4.3 The cut

Plain TypeScript, no GPU, `src/sprites/impostor/cutHull.ts`:

1. Shrink the alpha of each picture to 64 × 64, a cell set when any of its texels is. Only the
   outline counts from here on.
2. For each triangle of cells and seven directions in it (corners, middles of the edges, centre),
   carry the outlines of its three pictures onto the quad of that direction, into one raster. The 18
   triangles around the zenith take 45 directions, since the pictures roll fastest there. Grow the
   raster by one cell.
3. Choose the nine lines by dynamic programming over the rows, then move single lines as long as the
   area of the strip shrinks. The ends of each line go inwards as far as both bands beside it allow.
4. Write nine texels `(height, left, right, 0)` and a tenth, `(top, left, right, bottom)`, the
   rectangle of §2.4. A vertex reads one or the other, so it is always one fetch.

Checked in the model of §2.3. The strip cuts off no cell of the raster it was built from. From
random directions in 60 of the 242 triangles, the 18 around the zenith among them, no content left
the cut, with the camera far away and with it 6 radii off. Seven directions around the zenith would
not have been enough: 0.005 of the radius stuck out. The pictures are orthographic and a near camera
is not, so closer in the cut fails: without the grown cell, content stuck out by up to 0.11 of the
radius at 4 radii and 0.13 at 3. The guide gives 6 radii as the nearest distance; closer than that
is the place of the mesh.

### 4.4 The fragment shader

1. Three samples of the surface, read in the planes of the pictures: coverage `a` and depth. Each
   depth gives the distance `t` along the ray of the fragment at which that picture sees the object.
2. One shared distance, `t = Σ(w · a · t) / (Σ(w · a) + 0.1)`. The point of the ray at that distance
   is projected into all three pictures.
3. Three samples of the colour there, weighted and summed. Where the sum of the coverage lies below
   the alpha test the alpha is 0, else 1, and the alpha test of the material does the rest. The
   threshold is spread by ±0.2 over neighbouring pixels with a fixed screen pattern.
4. Three samples of the surface there, for the normal, turned by the yaw. Then the light.

Measured in the spike on a small tree of a trunk and 11 thin fronds, a sheet of 12 × 128, the camera
8 radii off. Overlap is the share of pixels the drawn mesh and the impostor have in common, the mean
of eight directions from the horizon to the zenith. The steps are the changes between 49 pictures of
an orbit, 0.01 rad apart:

| blend | overlap | largest step ÷ median step |
| --- | --- | --- |
| no depth | 0.71 | 6.6 |
| each picture corrected by its own depth | 0.82 | 3.8 |
| one shared distance | 0.90 | 2.9 |
| one shared distance, the 0.1 in its divisor | 0.87 | 2.4 |
| **the same, with the spread threshold** | **0.84** | **1.5** |
| the mesh itself | 1 | 1.3 |

The 0.1 keeps a picture whose weight is almost 0 from deciding the distance alone. A second round of
the correction made it no better, and 16 views in place of 12 gained nothing in overlap. Both constants
are set anew on the palms of the demo in phase A.

This costs nine samples where a blend without depth takes six. Two ways to lower that are phase B's
to measure: a `Discard` between the steps 3 and 4, and no correction for sprites so small that the
shift stays below a pixel.

The level comes from the vertex, so no sample needs a derivative. Blended alpha thins out fine
fronds at small levels: the alpha is raised with the level before the test, by a factor phase A sets
against the coverage of level 0. `alphaToCoverage` stays a material parameter of the caller, for a
multisampled target.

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
triangle, basis, each in TypeScript and TSL, held to each other by a test), `cutHull.ts`, the
features and the pass. Public through `src/sprites/public-api.ts`.

- The sheet is the caller's and owns its three textures; `FeatureSprites` disposes none of them.
- `bakeImpostor()` leaves the renderer as it found it — render target, MRT, clear colour,
  `autoClear` — also when it throws, and then disposes what it built.
- Refused, in the words the repository uses: options out of their range, an object without a mesh or
  with a `SkinnedMesh`, an object whose bounding sphere is empty or not finite, a renderer not yet
  initialized, a sheet above the texture limit of the device.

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

| phase | builds | done when |
| --- | --- | --- |
| **0** — a throwaway spike, **done** | the bake in one render call with two outputs, the read-back, `flat` varyings, samples by level; beyond that the projection of §4.2 and the blend of §4.4 | all hold under WebGPU on a GPU and under WebGL 2 in Chromium, Firefox and WebKit. It changed §4.1 (the copy before the mipmaps), §4.2 (the clamp) and §4.4 (the depth, until then a later phase) |
| **A** — the impostor | `octahedron.ts`, `bakeImpostor()`, the kind without the cut, the blend with depth, the light; `palms.glb` of §8.2, the subject the later phases measure; specs, browser test, guide, catalog | the measure "no popping" and "both renderers alike" of §1 |
| **B** — the cut | `cutHull.ts`, `ImpostorHull`, the far cut; the two savings of §4.4 | the area measure of §1 on the palms of the demo; GPU time of 10 000 palms with the strip against the tight rectangle, written down here. If the strip is not faster, the rectangle stays and the strip goes |
| **C** — shadow and demo | `ImpostorShadowPass`; the lookbook demo (§8) | the demo runs with its panel, preview and assets |
| **D** — ordinary sprites | `bakeFrameHulls()`, `FrameHull` | `swaying-grass` draws the same picture with less area |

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

The bake runs in the page, three sheets at 12 × 128, 75 MB of textures. So the download is the
meshes, and the panel can bake again with other options.

### 8.3 How it draws

- **Ground**: a flat plane under the grove, so that planar shadows fit; the dunes rise outside it.
- **Forest**: positions by a seeded scatter with a least distance, in chunks of §4.5, one mesh per
  growth and chunk.
- **Near palms are meshes.** Where a texel of a sheet would cover more than 1.5 pixels, the page
  hides the sprite (`Visible`) and draws the palm in an `InstancedMesh`. Both are lit by one
  function, handed to `impostorLight({shade})`: three soft steps of light, warm to violet.
- **Shadows without stacking.** Overlapping transparent shadows add up to black in a dense grove.
  The page draws `ImpostorShadowPass` from above into one texture with `MaxEquation` blending, and
  the sand reads it. One `FeatureSprites` per growth, over the whole grove and shown only to that
  camera, draws it, and only when the sun moves, so a still sun costs no shadow work per frame.
- **Wind**: a small sway of the crowns as a mesh stage of the page. The shadows stay still.
- **Stage**: `Stage2D` with a `CameraProjection` in a `StageRenderer`, `OrbitControls` kept above
  the sand, a flight at the start that any input ends, and under `prefers-reduced-motion` neither
  flight nor sway.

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

`_palm-grove.json` carries the tags, `pnpm lookbook:generate-previews --only=palm-grove` the
preview.

## 9. Tests

**Vitest.** `octahedron.spec.ts`: encode and decode are inverse over a grid and at the corners,
weights sum to 1 and are continuous across every edge, the triangle is the one of the cut.
`cutHull.spec.ts`: no set cell outside the strip, on random blobs, a thin diagonal, a single texel
and an empty picture; never larger than the tight rectangle; the area of a fixture palm held to a
number. Feature and pass specs for graph, refusals and `checkKind`; a spec that the renderer state
survives a bake that throws. The allocation spec of the sprites covers `scale` and `yaw`.

**Browser** (`sprites-impostor.test.js`, WebGPU and WebGL 2): an object of six coloured sides shows
the right colour from each cell; the drawn impostor against the drawn mesh from directions on and
between cells, as a share of differing pixels; cut on and off give the same picture; a `yaw` turns
picture and light; the shadow does not change when the camera moves; an orthographic camera; a
moved, turned and evenly scaled mesh; `SpritePicker` hits the trunk and not the empty corner.

## 10. Docs and agent package

A part "Impostors: a 3D object as a sprite" in `docs/sprites.md` — scenario and recipe first, then
the table of options, the limits (6 radii, memory, opaque only) and the forest recipe —, with
figures under `docs/images/sprites/`; the slots and bands in "The pipeline". Catalog:
`sprites/impostors.md`, and `sprite-features/table-frame.md` names it under "Not for". A row in the
skill's table; `CHANGELOG.md`.

## 11. Left out

- **Saved sheets**: a bake takes place at load; a file format comes when a page cannot afford it.
- **Animated objects**: every pose is a sheet of its own. Sway in the vertex shader covers trees.
- **A cross-fade between mesh and impostor**: the demo swaps where both look alike. A dithered fade
  needs a stage on the mesh as well, which is the page's.
- **Depth per pixel**: writing it costs the early depth test for every sprite. Crowns that touch
  meet in a straight line.
- **Several objects in one sheet**: one draw call per kind of tree is cheap enough for a handful.
- **Shadows on uneven ground and through three's shadow maps.**
