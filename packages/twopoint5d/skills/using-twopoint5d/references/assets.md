# Assets: "I have this art"

One section per kind of art of the catalog (`catalog/kinds.yaml`, "I have …" in `CAPABILITIES.md`):
which loader or store item reads it, which entries take it, and what to ask the user before writing
code. Read the art itself first — the json of a sheet answers most questions (frame names, tags,
sizes) without asking.

Most art goes through one `TextureStore` catalog — one json next to the images, every image fetched
once, the textures owned and released by the store
([textures, quick start](https://twopoint5d.dev/docs/textures/#quick-start)):

```json
{
  "defaultTextureClasses": ["nearest", "srgb"],
  "items": {
    "hero": {"atlasUrl": "hero.json"},
    "tiles": {"imageUrl": "tiles.png", "tileSet": {"tileWidth": 16, "tileHeight": 16}},
    "floor": {"imageUrl": "floor.png", "texture": ["flipy", "repeat", "anisotropy"]}
  }
}
```

An item builds a tile set when it names `tileSet`, an atlas when it names `atlasUrl`, an image when
it names `imageUrl`; `store.getAsync(id, ['atlas', 'texture'])` hands the values out
([getting values out](https://twopoint5d.dev/docs/textures/#getting-values-out)).

**Ask about every kind of art:** pixel art or painted? Pixel art takes the texture class `nearest`
and a display `pixelZoom` or `pixelSnap`; a painted or photographed image `linear`. The layer
files of a `StageArt` take no texture class — the art packs them into an atlas of its own —, so
pixel art there names `filter: 'nearest'` beside `files`. A colour map always names `srgb` — a
store starts from no texture class, so name them in `defaultTextureClasses`
([texture classes](https://twopoint5d.dev/docs/textures/#texture-classes)).

## Single image

One PNG or JPEG that is used as it is.

- **Read by:** `TextureFactory#loadAsync(url, classes)` for one texture you own, or a store item
  `{"imageUrl": …}` whose texture the store owns. [The texture factory](https://twopoint5d.dev/atlas/textures/texture-factory/),
  [a texture resource on its own](https://twopoint5d.dev/atlas/textures/texture-resource/),
  [the texture store](https://twopoint5d.dev/atlas/textures/texture-store/).
- **Taken by:** [the colour map](https://twopoint5d.dev/atlas/sprite-features/texture-color/) of a
  sprite — `TexturedSpriteKind` with `setTexCoords(0, 0, 1, 1)` shows the whole image
  ([presets](https://twopoint5d.dev/atlas/sprites/sprite-presets/)); an image for
  [stage transitions](https://twopoint5d.dev/atlas/director/stage-transitions/).
- **Ask:** is it for a sprite or for a mesh of three.js? Every atlas and sprite texture is read with
  `flipY = false`; a texture for a three.js mesh names `flipy`. Does it tile (`repeat`)?

## Grid sprite sheet

One PNG with frames of equal size in rows and columns.

- **Read by:** a store item with `tileSet` — `tileWidth`, `tileHeight`, `margin`, `spacing`,
  `padding`, `tileCount`, `firstId` — which builds a `tileSet`, the `atlas` of its tiles and the
  texture; `frameBasedAnimations` over its tiles by `tileIds` or by `firstTileId` and `tileCount`,
  timed by `duration`, `frameRate` or `durations`, played `'loop'`, `'once'` or `'pingpong'`
  ([the catalog](https://twopoint5d.dev/docs/textures/#the-catalog)).
- **Taken by:** [tile sets](https://twopoint5d.dev/atlas/textures/tile-sets/),
  [tile maps](https://twopoint5d.dev/atlas/tile-maps/tile-map/),
  [frames out of an atlas](https://twopoint5d.dev/atlas/sprite-features/atlas-frame/),
  [animated frames](https://twopoint5d.dev/atlas/sprite-features/animated-frames/) and
  [frame-based animations](https://twopoint5d.dev/atlas/animation/frame-based-animations/),
  [presets](https://twopoint5d.dev/atlas/sprites/sprite-presets/),
  [palette swap](https://twopoint5d.dev/atlas/sprite-features/palette-swap/).
- **Ask:** the frame size; the margin around the grid and the spacing between frames; which tiles
  form which animation, at what frame rate, looped, once or ping-pong. Tile ids start at `1` and run
  row by row from the top left.

```json
{
  "items": {
    "walker": {
      "imageUrl": "walker-sheet.png",
      "tileSet": {"tileWidth": 64, "tileHeight": 64, "margin": 1, "spacing": 2},
      "texture": ["nearest", "srgb"],
      "frameBasedAnimations": {
        "walk": {"firstTileId": 1, "tileCount": 8, "frameRate": 12},
        "blink": {"tileIds": [9, 10, 9], "durations": [0.1, 0.05, 0.1], "playback": "once"}
      }
    }
  }
}
```

## Aseprite export

A sheet and a JSON file from Aseprite, with frame names and animation tags.

- **Read by:** a store item `{"atlasUrl": "fighter.json"}` — recognised by its `meta.app`, read by
  the `'aseprite'` adapter, its tags the animations of the item — or `AsepriteJson.parse(json)`,
  which answers the atlas, the `meta` and a `FrameBasedAnimations` with one animation per tag
  ([Aseprite sheets](https://twopoint5d.dev/docs/sprites/#aseprite-sheets)).
- **Taken by:** [Aseprite sheets](https://twopoint5d.dev/atlas/textures/aseprite-sheets/),
  [animated frames](https://twopoint5d.dev/atlas/sprite-features/animated-frames/) with
  `AnimatedSpriteKind` ([presets](https://twopoint5d.dev/atlas/sprites/sprite-presets/)),
  [anchor](https://twopoint5d.dev/atlas/sprite-features/anchor/) (a pivot out of a slice),
  [nine-slice panels](https://twopoint5d.dev/atlas/sprite-features/nine-slice/) (the insets out of
  the centre of a slice), [palette swap](https://twopoint5d.dev/atlas/sprite-features/palette-swap/),
  and [stage art](https://twopoint5d.dev/atlas/stage-art/stage-art/) for a scene split by layers.
- **Ask:** which tags play once — Aseprite's "Repeat" field, or `playback: {kick: 'once'}` on the
  item; for a sprite, was it exported **without** "Split Layers" and "Split Tags"; which slices it
  carries (pivots, hit boxes, nine-slice insets). For a painted scene the export goes split by
  layers — the command is in
  [a scene out of an Aseprite file](https://twopoint5d.dev/docs/stage-art/#a-scene-out-of-an-aseprite-file).

## TexturePacker atlas

A packed atlas with a JSON file that names every frame and its rectangle.

- **Read by:** a store item `{"atlasUrl": …}` — TexturePacker and free-tex-packer jsons go to the
  `'texturepacker'` adapter, "JSON Hash" and "JSON Array", rotated and trimmed frames included — or
  `TexturePackerJson.parse()`. It reads frames, no animations: name them in the item's
  `frameBasedAnimations` by `frameNameQuery`, a regular expression over the frame names.
- **Taken by:** [TexturePacker and free-tex-packer atlases](https://twopoint5d.dev/atlas/textures/texturepacker-atlas/),
  [frames out of an atlas](https://twopoint5d.dev/atlas/sprite-features/atlas-frame/),
  [animated frames](https://twopoint5d.dev/atlas/sprite-features/animated-frames/),
  [nine-slice panels](https://twopoint5d.dev/atlas/sprite-features/nine-slice/),
  [frames out of a table](https://twopoint5d.dev/atlas/sprite-features/table-frame/),
  [stage art](https://twopoint5d.dev/atlas/stage-art/stage-art/) (layers packed by a packer),
  [atlas frames on meshes of one's own](https://twopoint5d.dev/atlas/textures/atlas-frames-on-meshes/).
- **Ask:** the frame names that make each animation and its frame rate. Trimmed frames: size the
  sprite by the `sourceSize` of its frames, not by their packed rectangle
  ([frames out of an atlas](https://twopoint5d.dev/docs/sprites/#frames-out-of-an-atlas)).

```json
{
  "items": {
    "sparks": {
      "atlasUrl": "sparks.json",
      "texture": ["linear", "srgb"],
      "frameBasedAnimations": {"flicker": {"frameNameQuery": "^spark-", "frameRate": 24}}
    }
  }
}
```

## Layered art

A scene cut into layers of its own, each one a separate image.

- **Read by:** `StageArt`, from three sources
  ([which source](https://twopoint5d.dev/docs/stage-art/#which-source)): an Aseprite file exported
  split by layers (`{store, id}` of an item with `atlasAdapter: 'aseprite'` — no code describes a
  layer); the layers of any paint tool as one full-canvas PNG each (`{files, baseUrl}`, the files
  listed bottom first, with `filter: 'nearest'` for pixel art); or those layers packed into a
  trimmed atlas (`{store, id}` with the stacking order in `only`).
- **Taken by:** [stage art](https://twopoint5d.dev/atlas/stage-art/stage-art/) and its
  [tracks](https://twopoint5d.dev/atlas/stage-art/art-tracks/); on a `ParallaxProjection` the
  layers get depth.
- **Ask:** which tool exported it; the stacking order, bottom first, when the source does not keep
  it; the pivots of the parts that turn; the depths of the layers for a parallax scene.

## Eight-direction renders

A prerendered object or character seen from eight sides.

- **Read by:** an atlas, then `FrameTable.fromAtlas(atlas, /^stalker_walk_/)` lays the frames into a
  data texture; `tableFrame({views: 8})` with `Yaw` picks the view the camera sees the sprite from
  ([directional frames](https://twopoint5d.dev/docs/sprites/#frames-out-of-a-table-tableframe)).
- **Taken by:** [frame tables](https://twopoint5d.dev/atlas/textures/frame-table/),
  [frames out of a table](https://twopoint5d.dev/atlas/sprite-features/table-frame/), with
  [axis billboards](https://twopoint5d.dev/atlas/sprites/axis-billboards/).
- **Ask:** the order of the views. The views of a frame are consecutive entries of the table, view 0
  the front, counted counter-clockwise seen from above; a sheet that counts clockwise is reordered by
  its names. And the naming of animation, view and frame in the frame names.

## glTF model

A 3D model in glTF or GLB format.

- **Read by:** the `GLTFLoader` of three.js (`three/addons/loaders/GLTFLoader.js`), as the guide
  loads it. Its scene goes into `stage.scene`, its cameras into `CameraProjection`
  ([a 3D scene through the cameras of a .glb](https://twopoint5d.dev/docs/stages/#a-3d-scene-through-the-cameras-of-a-glb)).
  One object of it, drawn many times as the model itself, goes into `FeatureMeshes` as its `parts`
  ([features on models of your own](https://twopoint5d.dev/docs/sprites/#features-on-models-of-your-own-featuremeshes));
  drawn thousands of times far off, through `bakeImpostor()`
  ([impostors](https://twopoint5d.dev/docs/sprites/#impostors-a-3d-object-as-a-sprite)) — near models and far
  impostors share their position, yaw and scale. A node of GPU instances (`EXT_mesh_gpu_instancing`) goes
  whole into `ImpostorField#plantFrom()` — a child node of it moves to another parent first, with
  `scene.attach(child)` —, and so do linked duplicates of one mesh with one material under one parent; a model of several materials needs the GPU instances
  ([a wood out of Blender](https://twopoint5d.dev/docs/sprites/#a-wood-out-of-blender-plantfrom)).
- **Taken by:** [looking through a camera](https://twopoint5d.dev/atlas/stages/camera-projection/),
  [the camera rig](https://twopoint5d.dev/atlas/camera/camera-rig/) (a move to the next viewpoint),
  [camera tracks](https://twopoint5d.dev/atlas/camera/camera-track/) (a camera animated in Blender,
  scrubbed by a scroll), [feature meshes](https://twopoint5d.dev/atlas/sprites/feature-meshes/) (trees,
  rocks, crates: one model many times, swaying, fading, flashing, dissolving with the sprite features),
  [impostors](https://twopoint5d.dev/atlas/sprites/impostors/) (a tree, a rock: one object as thousands of
  sprites), [impostor fields](https://twopoint5d.dev/atlas/sprites/impostor-field/) (a forest of a few
  species: near the camera as the model, far off as its impostor).
- **Ask:** which of its cameras are the viewpoints, which animations move a camera, and the aspect
  they were authored for. For an impostor: which node is the object, whether its origin lies at its
  foot, and how close the camera comes — nearer than 6 of its radii it is the place of the mesh. For
  `FeatureMeshes`: the same node and foot, how many copies at most (`capacity` is fixed), and whether
  the model is skinned or has morph targets — both are refused, every copy would stand in the base pose.
  For a forest: whether it is laid out in the file or to be scattered, how large a tree is in units of the
  scene, whether the trees have bones — `plantFrom()` refuses a `SkinnedMesh` —, and whether copies lean —
  a field draws upright ones, and `straighten` says what becomes of the others.

## Bitmap font

A font as an atlas of glyph images with its metrics.

- **Read by:** `BitmapFont.parse(source)` — AngelCode BMFont as text (`.fnt`), XML or JSON; it
  answers the font and an atlas with one frame per char. The page image is loaded apart — a
  `TextureFactory` with `['nearest', 'srgb']` for a pixel font — and stays yours
  ([bitmap fonts](https://twopoint5d.dev/docs/text/#bitmap-fonts)).
- **Taken by:** [bitmap fonts](https://twopoint5d.dev/atlas/text/bitmap-fonts/),
  [bitmap text](https://twopoint5d.dev/atlas/text/bitmap-text/) — `writeText()` writes one sprite
  per glyph into a `FeatureSprites` of a kind with `InstancePosition`, `QuadSize` and `AtlasFrame`,
  `TexturedSpriteKind` for one — and [palette swap](https://twopoint5d.dev/atlas/sprite-features/palette-swap/)
  for colour cycling.
- **Ask:** is it on **one** page (a font of several pages is refused — export it onto one larger
  page), and in text, XML or JSON (the binary BMFont format is not read)?
