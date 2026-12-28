# Lookbook asset sources

The generators of the assets under `apps/lookbook/public/assets/<demo>/`, one directory per demo,
and the contract between them and the demos: every output file, its format, its frame names,
palette rows, nine-slice insets and font metrics. A demo is built from this file alone.

`cardboard/` is older and separate: a Python pipeline with its own README, not part of the build
below.

## Rerun

```sh
pnpm lookbook:assets                              # every demo
pnpm lookbook:assets --only=platformer,ui-panels  # some
pnpm lookbook:assets --skip-render                # reuse Blender's render cache
```

`build.mjs` empties `public/assets/<demo>/`, runs `<demo>/generate.mjs`, and formats the JSON it
wrote with Biome (the repo's lint holds every JSON file to it). The outputs are committed; no
build or check of the repo runs the generators, so a change to an asset is a commit of the
generator and its output together. The output is the same, byte for byte, on every run with the
same versions of Node, sharp, Blender and Aseprite — save where Cycles renders or bakes on a GPU, which
schedules its samples a little differently each time: `matte-3d` and `portal` of `stage-masks`, the two
`camera-rig-*` scenes, `stage-art-machine`, `stage-art-depth`, `stage-art-layer-files`, `particles`, `pick-targets` and `emissive-maze` come out the same picture, not
the same bytes, and their sections say by how much.

Requirements: Node (the repo's), `sharp` (a devDependency of the lookbook) to decode the
committed raw images and to resize, and for `boomer-shooter-corridor`, `stage-masks` (its
`matte-3d` and `portal`), `camera-rig-two-rooms`, `camera-rig-into-the-map`, `stage-art-machine`, `stage-art-depth`, `stage-art-layer-files`, `particles`, `pick-targets`, `emissive-maze`, `palm-grove`, `gale-wood`, `hacker-wood`, `beast`, `gulper`, `shieldmaiden-ride`, `terrace-glider`, `ash-drift`, `tall-grass`, `long-shadows` and `dead-mile` Blender on the PATH (tested with 5.2 LTS and 5.3 —
`palm-grove`, `gale-wood`, `hacker-wood`, `shieldmaiden-ride`, `terrace-glider`, `ash-drift`, `tall-grass`, `long-shadows` and `dead-mile` with 5.3 alone —, falls back to `/usr/bin/blender`), run headless with `-b --factory-startup`; for `stage-art-aseprite`,
`stage-art-depth` and `landing` Aseprite — the binary `ASEPRITE` names, else `aseprite` on the PATH (tested with 1.3.17.2), run
headless with `-b`. No
network, no ComfyUI, no Higgsfield: what one of them made is a curated source committed under
`<demo>/raw/` next to a `source.json` that records prompt, seed or job, workflow or model, and settings.

`pnpm typecheck` checks the generators as JavaScript (`checkJs`, `assets-src/tsconfig.json`,
the lookbook's `assets:check`), and `pnpm lint` formats and lints them like every other file.

## Layout

| path | role |
| --- | --- |
| `build.mjs` | the entry point of `pnpm lookbook:assets` |
| `lib/png.mjs` | PNG encoder (exact pixels, no colour profile) and a decoder via sharp |
| `lib/image.mjs` | `Img`, the RGBA canvas; colours, ramps, seeded `Rng`, value noise, Bayer dithering, ASCII pixel art |
| `lib/pack.mjs` | shelf packer, with optional trimming or a box given per frame |
| `lib/formats.mjs` | the JSON and text layouts: TexturePacker hash, free-tex-packer hash, Aseprite hash, BMFont text and JSON |
| `lib/ttf.mjs` | a TrueType reader and rasterizer without anti-aliasing, for pixel fonts — and, rasterizing larger, the source of `supersample` |
| `lib/bmfont.mjs` | builds a BMFont from a font: a pixel font at native size or scaled up by a whole number, a vector face rasterized larger and box-filtered down (`supersample`) |
| `shared/fonts/` | the source fonts of the bitmap fonts, one directory each with its licence: `press-start-2p/` (every pixel font), `share-tech-mono/` (the glyphs of `hacker-wood`) |
| `<demo>/generate.mjs` | the generator of one demo |
| `stage-masks/<demo>/` | the generators of the stage-masks demos, one directory each, run together by `stage-masks/generate.mjs` |

## Conventions for every demo

- **Pixel art at native resolution.** Load with `nearest` filtering (`["nearest", "srgb"]` in a
  `textures.json` item) and scale up in the scene. The soft glows (`sine-scroller/saber-glow`,
  `rope-bridge` blade) are the exception and may also take `linear`.
- **Straight alpha**, no premultiplied edges. Pixel-art sprites are opaque or clear, nothing in
  between; the colour of a clear pixel is 0.
- **Atlases** are TexturePacker "JSON (Hash)" unless the section says otherwise — the layout of
  the atlases already in `public/assets/`, read by `TexturePackerJson.parse()` and by a
  `textures.json` item with `atlasUrl`. Frames are packed untrimmed unless noted, 2 pixels apart.
- **Fonts** are AngelCode BMFont in two flavours with the same metrics: the text format (`.fnt`)
  and JSON in the layout of `parse-bmfont-ascii` / `load-bmfont` (`pages`, `chars`, `info`,
  `common`, `kernings`). One page each, `chnl=15`, no kerning pairs (the source font is
  monospaced). The pixel fonts derive from *Press Start 2P* by CodeMan38, the one exception from
  *Share Tech Mono* by Carrois Type Design (`hacker-wood`, anti-aliased: its glyphs are rasterized
  at four times the size and box-filtered down, with partial alpha, so it loads with `linear`
  filtering); both under the SIL Open Font License 1.1. The licence travels with the font as
  `OFL.txt`, and — the source names being reserved ('Share' for the second face) — the derived
  faces carry names of their own.
- **Palettes** for `PaletteSwap` are small PNGs: row 0 the source colours, each further row a
  replacement set of the same length. Every pixel of the image they belong to uses a row-0
  colour exactly, which the generator checks.

## vector-balls

`vector-balls/balls.png` (128 × 128) + `balls.json`, TexturePacker hash, untrimmed.

| frame | size | what |
| --- | --- | --- |
| `ball-red`, `ball-orange`, `ball-yellow`, `ball-green`, `ball-cyan`, `ball-blue`, `ball-purple`, `ball-pink` | 32 × 32 | a ball shaded in eight bands, white highlight upper left, a faint bounce light lower right |
| `ball-white` | 32 × 32 | the same in greys, for `Tint` |
| `ball-shadow` | 32 × 12 | a floor shadow, dark violet in four alpha steps (40–160) |

## sine-scroller

| file | format | what |
| --- | --- | --- |
| `chrome-32.fnt`, `chrome-32.json`, `chrome-32.png` (512 × 256) | BMFont | the chrome scroller font, ASCII 32–126 |
| `chrome-32-palette.png` (16 × 4) | palette | the 16 colours of the chrome font and three replacement rows |
| `pixel-8.fnt`, `pixel-8.json`, `pixel-8.png` (128 × 64) | BMFont | plain white 8 px font, ASCII 32–126, for `Tint` (above 1 it glows) |
| `OFL.txt` | text | the licence of both fonts |
| `copper-bars.png` (4 × 144) | image | nine copper bars of 16 rows each, stretch horizontally |
| `cycle-tunnel.png` (128 × 128) + `cycle-tunnel-palette.png` (16 × 4) | image + palette | a two-armed spiral tunnel for colour cycling |
| `saber-glow.png` (128 × 128) + `saber-glow.json` | TexturePacker hash | light-saber glow strips |

**`chrome-32`** — `size=32 lineHeight=36 base=28`, every glyph advances 32 pixels. The 8 px source
glyphs are scaled 4× and outlined by 2 pixels (8-neighbourhood), so a glyph's box reaches 2 pixels
beyond its cell: `xoffset` and `yoffset` go down to −2. The capitals stand on the baseline at
y = 28; descenders (`g j p q y , ;`) reach y = 32. The fill is a chrome gradient in bands of two
rows: deep blue sky brightening to a white horizon at rows 12–13, a dark brown line at 14–15, the
ground from brown to pale gold below.

**`chrome-32-palette.png`** — 16 entries per row; entry 0 is the outline `#0a0418`, the same in
every row; entries 1–15 the gradient from the top of the letters down. Cycle entries 1–15 with
`paletteShift` to run the colours through the letters.

| row | colours |
| --- | --- |
| 0 | the source chrome: `#1a2a6c` … `#ffffff` (sky, entries 1–7), `#2a1408` (horizon, 8), `#5a2c0c` … `#fffadc` (ground, 9–15) |
| 1 | rainbow, cyclic — 15 hues |
| 2 | copper / gold, dark at both ends |
| 3 | ice, cyclic — deep blue to pale cyan and back |

**`pixel-8`** — `size=8 lineHeight=10 base=7`, advance 8, white, no outline. The capitals stand on
the baseline at y = 7, descenders reach y = 8. The same font is in `ui-panels/`.

**`copper-bars.png`** — bar *n* (0–8) is rows `16·n` to `16·n + 15`: red, orange, yellow, green,
cyan, blue, purple, magenta, and bar 8 in greys for `Tint`. Each bar runs dark → saturated →
near-white → back in eight steps, symmetric.

**`cycle-tunnel`** — the image uses exactly the 16 colours of palette row 0: the greys `i · 17`
(`#000000`, `#111111`, … `#ffffff`), entry *i* for grey *i*. Cycle all 16 entries.

| row | colours, cyclic |
| --- | --- |
| 0 | greys, the source |
| 1 | rainbow, 16 hues |
| 2 | fire: black-red → orange → yellow-white → back |
| 3 | sea: deep blue → pale cyan → back |

**`saber-glow`** — frames `saber-cyan`, `saber-green`, `saber-red`, `saber-purple`, `saber-white`
(a pale blue-white for `Tint`), each 64 × 16: a white core in rows 6–9, then the colour, its alpha
falling off to 0 at the edges. Every column is the same, so a strip repeats along its length
(`RepeatingTextureColor`); `Tint` above 1 plus bloom makes the glow.

## platformer

A street fight in a neon city, in the colours of the site. Pixel art at a high resolution: one pixel of it
is meant to be one CSS pixel or smaller.

| file | format | what |
| --- | --- | --- |
| `fighter.png` + `fighter.json` | Aseprite hash, trimmed | the fighter, 36 frames |
| `bot.png` + `bot.json` | Aseprite hash, trimmed | the bot, 12 frames, in palette row 0 colours |
| `bot-palette.png` (16 × 4) | palette | the bot's source colours and its acid, cyan and magenta variants |
| `tiles.png` (256 × 256) | tile set, 64 × 64, four a row, no margin, no spacing | the street and what stands on it |
| `bursts.png` + `bursts.json` | TexturePacker hash, untrimmed | the star of a hit, the dust of a landing |
| `sky.png` (4096 × 1024), `skyline.png` (1366 × 640), `streets.png` (2772 × 1024) | image | three parallax layers, back to front |
| `street-fight-kit.zip` | zip, stored | all of the above and a `README.md`: the starter kit of `/agents/` |

**ComfyUI** painted the curated sources once, ink on white: 26 poses of the fighter, six of the bot, two
streets and a skyline under `platformer/raw/`, recorded in `raw/source.json` with prompt and seed. The
poses of the fighter follow skeletons, which `raw/pose.py` draws. The generator needs Node and sharp alone.

- **`dye.mjs`** — every pixel goes through a ramp picked by the hue it was painted in, the picture is drawn
  small, takes the colours of a fixed palette, is opaque or clear, and gets the paper edge of a sticker, 2
  pixels wide: it keeps dark clothes readable in front of a night city. The ramps hold the colours of
  `src/styles/skin.css`; a colour changed there changes here.
- **`fighter.mjs`, `bot.mjs`** — the paintings of each animation, their timing, where the feet stand. The
  idle and the ride are one painting each, bent by a breath and a bob.
- **`city.mjs`** — the streets are joined and closed to a ring along the cut of the least difference; every
  piece of paper that is no sky takes a neon of its own; the sky and its moon are drawn, in halftone.
- **`street.mjs`** — the tiles and the bursts, vectors set in hard pixels.
- **`kit.mjs`** — the notes in the zip. They name every tag, tile id and size below: change them together.

**The Aseprite sheets** follow Aseprite 1.3's `--format json-hash` export with `--trim
--list-tags --list-layers --list-slices`: frame keys `"fighter 0.aseprite"` … in frame order, each with
`frame`, `rotated`, `trimmed`, `spriteSourceSize`, `sourceSize` and `duration` (ms); `meta.app` is
`https://www.aseprite.org/`, `meta.frameTags` holds `name`, `from`, `to` (inclusive), `direction`, `repeat`
and `color`, `meta.slices` one slice `pivot` over the whole canvas. `repeat` is Aseprite's "Repeat" field,
written as Aseprite writes it — a string, `"1"`, and only on a tag where it is set: the one-shots carry it,
the loops none. Both figures face **right**; mirror them with `Flip`.

**`fighter`** — orange ponytail, yellow jacket, red ribbon, violet cargo pants, cyan sneakers, about 235
pixels tall. Canvas 384 × 304, `pivot {x: 176, y: 295}`, the ground below her. No frame carries the height of
a jump: in the air her hips hold one height, a little above that of her run, and the game moves her.

| tag | frames | repeat | durations (ms) |
| --- | --- | --- | --- |
| `idle` | 0–7 | — | 90 each — a breath |
| `run` | 8–15 | — | 70 each — two steps |
| `jump`, `fall` | 16, 17 | — | 100 — one frame each, held by the game |
| `land` | 18 | `"1"` | 110 |
| `punch` | 19–21 | `"1"` | 60, **170**, 80 |
| `kick` | 22–26 | `"1"` | 60, 50, **250**, 70, 60 — chamber, unfold, the held high side kick, chamber |
| `flying-kick` | 27–32 | `"1"` | 80, 70, 70, **360**, 100, 100 — crouch, take-off, tuck, the held kick, descent, landing |
| `hit` | 33–34 | `"1"` | 90, 210 |
| `win` | 35 | — | 100 |

The longest frame of a strike is the one that hits.

**`bot`** — a clawed robot on one ball wheel. Canvas 384 × 304, `pivot {x: 184, y: 295}`.

| tag | frames | repeat | durations (ms) |
| --- | --- | --- | --- |
| `roll` | 0–5 | — | 80 each |
| `attack` | 6–8 | `"1"` | 260, **280**, 90 — wind-up, the claw stretched out, back |
| `hit` | 9 | `"1"` | 190 |
| `die` | 10–11 | `"1"` | 130, 400 — topples, lies in a heap; holds the last frame, then `Fade` |

**`bot-palette.png`** — 16 entries, one row per variant: white (the source), acid, cyan, magenta. Every pixel
of `bot.png` is exactly one of the row-0 colours (checked by the generator). Entry 0 paints the ink, 1–3 the
dark body, 4–7 the armour from dark to light, 8–11 its lights from dark to light, 12 the paper edge; 13–15 are
free. The rows stand in `bot.mjs`.

**`tiles.png`** — tile ids count from 1, row by row. One stands on the street, on the crates and on a beam,
which fills the upper half of its tile.

| | | | |
| --- | --- | --- | --- |
| 1 street, left end | 2 street | 3 street, tagged | 4 street, right end |
| 5 wall, left end | 6 wall | 7 wall with pipes | 8 wall, right end |
| 9 beam, left end | 10 beam | 11 beam, right end | 12 scaffold |
| 13 crate | 14 crate, tagged | 15 fence | 16 neon sign |

**`bursts`** — `burst-0` … `burst-3` (160 × 160), `dust-0` … `dust-2` (120 × 50), drawn about their middle.

**The parallax layers** repeat sideways without a seam.

| layer | content | bottom edge above the street | scroll factor in the demo |
| --- | --- | --- | --- |
| `sky.png` | opaque, night to dusk in halftone, one moon; above it the sky goes on in `#12063c` | 0 | 0.04 |
| `skyline.png` | towers in the haze | 90 | 0.18 |
| `streets.png` | two streets and their neon, cables running out at the top | -30 | 0.5 |

## boardwalk-brawl

A closed pleasure pier at dusk, a punk boxer and the harbour police, from `boardwalk-brawl/generate.mjs`.
**ComfyUI** made the photographs once — the figures, the fairground, the sky and the sea under
`boardwalk-brawl/raw/`, recorded in `raw/source.json` with prompt, seed and licence. Nobody and no place in them
exists. The generator needs Node and sharp alone.

| file | format | what |
| --- | --- | --- |
| `boxer.webp`, `boxer.json` | Aseprite hash, trimmed | the player |
| `officer.webp`, `officer.json` | Aseprite hash, trimmed | the police |
| `pier.webp` | tile set, 64 × 64, `padding: 2` | the pier; the padding repeats the border of each tile, so a `linear` filter meets no neighbour |
| `pier.json` | see below | the plan and the tile ids |
| `sky.webp` (2 × 1536 × 864), `coast.webp` (2 × 1536 × 640), `coaster.webp` (2 × 1024 × 350), `waves.webp` (2 × 1024 × 384) | tile sets of two | a strip and its mirror image: any order of the two meets without a seam. The sky runs into `#2a2350` at the top, the colour to clear with; the coast is clear above the haze of its horizon, the waves above their crest |
| `fair.webp`, `fair.json` | TexturePacker hash | `gate`, `carousel`, `booth-a` … `booth-d`, `rim`, `gondola` and `legs` of the wheel, `lamp` (the iron dark, the globes lit), `bollard`, `gull-0`, `gull-1`, `balloon` and `bunting` (white, for `Tint`), `glow` |
| `props.webp`, `props.json` | TexturePacker hash | `machine`, `tv` (its glass is dark: a screen goes over it), `crate`, `barrel`, `corndog`, `shadow` |
| `particles.png`, `particles.json` | TexturePacker hash | `impact-0` … `impact-3`, `spark`, `puff`, `splinter`, `drop`, `paper-0` … `paper-3` |
| `portrait-boxer.webp`, `portrait-officer.webp` (112 × 112) | image | the faces of the HUD |

All of it is photographic: load with `["linear", "no-mipmaps", "srgb"]`.

**The figures** stand on a canvas of 480 × 480 and face right. The slice `pivot` is the pixel under the feet,
(208, 455), in every frame; the slice `body` has a key per frame, worked out from the silhouette: the columns that
hold a good part of the figure, so an outstretched arm is no body. Draw them at 0.75 units a pixel.

| tag | in | plays |
| --- | --- | --- |
| `idle` | both | ping-pong |
| `walk` | both | loop |
| `jab`, `cross`, `lunge`, `uppercut`, `dive` | `boxer` | once; the key frame, the fist at its farthest, is held longest |
| `jump`, `win` | `boxer` | once, holds its last frame |
| `windup`, `punch` | `officer` | once; the drawn-back fist, then the fist at its farthest is held longest |
| `hurt` | both | once |
| `stagger` | `officer` | once, runs into `fall` |
| `fall` | both | once, holds its last frame: flat on the back |
| `rise` | both | once: the frames of `fall`, `reverse` |

Which frame of which clip a tag shows, and for how long, stands in `figures.mjs`.

**The pier.** `pier-plan.mjs` is the level: the height of the deck per column of 64 units, and the planks that are
missing. `pier.mjs` looks up every pixel along its line of sight — a point `d` deep lies `d` higher and `d / 2`
further right —, cuts the picture into tiles and keeps each one once. `pier.json` holds `tile`, `depth`, `shear`,
`columns` (`height`, `holes` as from and to in depth) and the grid: `cols`, `rows`, `top` — its first row on a
`Map2D` whose rows run down from y = 0 —, and `tiles`, the ids row by row, 0 for a clear one.


## rooftop-duel

Two fighters on the roof of a skyscraper, the roofs around them and a storm, from `rooftop-duel/generate.mjs`.
**Higgsfield** (GPT Image 2.6) painted all of it once: first the key art, then every sheet after it, so that ink, dots
and colours belong together. The curated pictures lie under `rooftop-duel/raw/`, recorded in `raw/source.json` with
job, prompt, reference and date. Nobody and no place in them exists. The generator needs Node and sharp alone:
`cutouts.mjs` takes the green screen away and cuts a sheet into its drawings, `figures.mjs` builds the fighters,
`generate.mjs` everything else.

| file | format | what |
| --- | --- | --- |
| `kite.webp`, `kite.json`, `anvil.webp`, `anvil.json` | Aseprite hash, trimmed, 4096 × 2048 | the fighters, 24 poses each |
| `props.webp`, `props.json` | TexturePacker hash | what stands: `tank`, `hut`, `vent`, `chimneys`, `fan`, `billboard`, `dish`, `pipes` |
| `soft.webp`, `soft.json` | TexturePacker hash | what bends: `banner-red`, `banner-petrol`, `sheet`, `top`, `trousers`, `hoodie`, `towel`, `shirt`, `tarp` hang straight down from their upper edge; `weed-0` … `weed-4` and `mast-0` … `mast-3` stand on the lower one |
| `fx.webp`, `fx.json` | TexturePacker hash | `star`, `spark`, `swoosh`, `streak`, `puff`, `splash`, `blot`, `paper-0` … `paper-2`, `steam-0`, `steam-1` |
| `bolts.webp`, `bolts.json` | TexturePacker hash | `bolt-0` … `bolt-3`, from the top down |
| `scarf.webp` | image | a ribbon, tied at its left end |
| `coat.webp`, `flap.webp`, `banner.webp` | image | cloth, held by the upper edge |
| `floor.webp`, `facade.webp` (1024 × 1024) | image, tiles both ways | wet tar, its puddles in one plain petrol with blue far above red, which a shader can tell by; a wall of windows |
| `parapet.webp` (2048 wide) | image, tiles along x | the edge of the roof, from its wet lip down |
| `gust.webp` (2048 wide) | image, tiles along x | a front of mist, its crests blown to the right |
| `sky.webp`, `skyline-far.webp`, `skyline-near.webp` (2560 wide) | image | clouds; two rows of towers on a clear ground |

Load with `["linear", "mipmaps", "srgb"]`, the tiling ones with `"repeat"` as well. The frames lie 8 pixels apart.

**The fighters** stand on a canvas of 1080 × 900 and face right, red light on their back, blue on their front. The four
sheets of a fighter were painted at slightly different scales; `figures.mjs` evens them out by the size of the head and
holds for each pose the ground under the hips and the points cloth is tied to, both read off the drawing by eye. The
slice `pivot` is the ground, (440, 800), in every frame; in the air it stays as far below the belt as in the guard.
`tie-0` is the nape of Kite, and the back end of Anvil's sash, `tie-1` its front end, a key per frame.

| tag | plays |
| --- | --- |
| `idle`, `walk` | loop; `idle` holds two drawings, between which the page squeezes the figure |
| `jab`, `cross`, `uppercut`, `kick`, `airkick` | once; the longest frame is the blow at its farthest |
| `rise`, `tuck`, `fall`, `dash`, `land` | once, one pose each: a jump on its way up, at its height and down |
| `hurt`, `doubled`, `thrown`, `down`, `getup` | once: hit in the face, in the stomach, off the feet, on the back, up again |
| `win` | once, holds its last frame |

## shieldmaiden-ride

A Scandinavian prairie, what grows and stands on it, and the shieldmaiden who rides over it on a unicorn, from
`shieldmaiden-ride/generate.mjs`. Each part has a generator of its own that also runs by itself, `node trees.mjs`,
and leaves the other files alone. Trees and props are painted and modelled by code. **ComfyUI** made the concepts of
the two figures, their raw 3D models, the clouds and the flowers, once; they lie under `shieldmaiden-ride/raw/` with a
`*.source.json` each that holds model, prompt and seed. No generator runs ComfyUI. The land itself is no asset:
`src/demos/shieldmaiden-ride/landscape.ts` works it out.

Units are metres, y up; every node of `trees.glb` and `props.glb` stands with its foot at its own origin. No colour
carries the sun or a cast shadow: the page lights everything.

| file | what |
| --- | --- |
| `trees.glb` | six trees, materials `bark` (opaque) and `leaves` (`MASK` 0.4, double-sided) |
| `props.glb` | stones, target, fence, longhouse, longship; one atlas material `props`, and `rune` (`MASK`) on the runestone |
| `unicorn.glb`, `unicorn.json` | the unicorn, its gaits and when its hooves land |
| `maiden.glb` | the shieldmaiden, her gear and her clips |
| `clouds.webp`, `clouds.json` | TexturePacker hash: `cloud-1` … `cloud-4`, `bank-1` … `bank-3`, cut out of the blue by its saturation |
| `flowers.webp`, `flowers.json` | TexturePacker hash: two pictures each of `lupine`, `fireweed`, `cotton`, `harebell`, `daisy`, `poppy` and `rye`, 500 px high, the foot in the middle of the bottom edge |

**The trees.**

| node | width × height × depth | triangles |
| --- | --- | --- |
| `birch` | 6.3 × 11.4 × 5.7 | 8100 |
| `spruce` | 8.5 × 15.3 × 8.7 | 5784 |
| `pine` | 9.1 × 13.5 × 8.9 | 9284 |
| `rowan` | 5.1 × 6.3 × 5.3 | 6248 |
| `oak` | 16.9 × 12.7 × 15.5 | 11222 |
| `juniper` | 2.0 × 1.6 × 2.0 | 1288 |

A card of leaves carries the normal of the cloud of foliage it belongs to, so a crown takes the light as a few big
volumes. three turns the normal of a double-sided material round where it shows its back: draw and bake `leaves` with
`normalNode = normalViewGeometry`. `COLOR_0` multiplies the texture and holds occlusion, dark hearts and a tint per
clump. `TEXCOORD_1` is a weight for wind — x from 0 at the foot to 1 at the tips, y a phase per clump —, which the demo
does not use: it sways models and impostors by one `wave()`. The bark repeats along v.

**The props.**

| node | width × height × depth | what |
| --- | --- | --- |
| `runestone` | 2.25 × 2.69 × 1.43 | the carving faces +z; its part `rune` is nearly white, tinted by the vertex colour, for a glow of the page |
| `boulder_a`, `boulder_b`, `boulder_c` | up to 4.5 × 3.4 × 3.3 | granite, moss on top |
| `target` | 1.6 × 1.8 × 1.3 | the face looks along +z, its middle at (0, 1.08, 0.17), the straw 0.58 m in radius |
| `fence` | 5.6 × 1.5 × 0.3 | a piece of a skigard; repeats every 3 m along x, the slanted rails run into the next piece |
| `longhouse` | 14.1 × 6.0 × 7.7 | the long side along x, a door in each gable |
| `longship` | 18.8 × 10.2 × 6.1 | the bow towards +x, the keel at y = 0 |

**The unicorn**, one skeleton, rest pose along +z with the soles on y = 0, 1.62 m at the withers.

| node | triangles | what |
| --- | --- | --- |
| `body` | 24987 | the coat with the feathers of the fetlocks |
| `horn`, `tack` | 2338, 17369 | left out, the file is a wild horse |
| `eyes` | 1872 | paint them unlit, their highlights are in the picture |
| `mane`, `tail` | 33548, 21220 | locks with a thickness of their own, on the bones `spring_…` |

`COLOR_0` is no colour in both figures: red is metal, green hair, blue skin, alpha the width of the ink line. The bones
`spring_<chain>_<index>` are keyed by no clip; the page swings them. `seat` is where the rider sits, `hoof_fl` … `hoof_br`
are the soles. `unicorn.json` holds per clip the `duration`, the `speed` in m/s at which no hoof slides, and `landings`,
the share of the cycle at which each hoof comes down. The clips are `idle`, `walk`, `trot`, `gallop`, `graze` and, once,
`rear`; they are keyed at 60 a second, since at 30 the hooves of the gallop sank between two keys.

**The shieldmaiden**, 1.76 m without the wings of her helmet. The origin of the file is the point she sits on, for the bone
`seat` of the unicorn; the pose of the nodes is the ride, astride and along +z, so she rides without a clip as well.

| node | triangles | what |
| --- | --- | --- |
| `body`, `head` | 26900, 11500 | the material of the face is `face`; a bone is called `head` too |
| `outfit` | 32600 | tiara, wings, fur, brooches, gloves, breeches, skirt |
| `hair` | 20900 | `spring_hair0` is the plait, 1 to 5 the loose hair, 6 and 7 the locks before the shoulders |
| `cape` | 7400 | five chains `spring_cape0` … `4` of five bones, with a thickness: nothing is double-sided |
| `bow`, `quiver`, `bowstring` | 1900, 1700, few | the bones `bow_grip`, `arrow_rest` and `string_nock` hold an arrow |
| `shield`, `arrow` | — | plain meshes; the arrow is 0.8 m along +z, its nock at the origin |

In `COLOR_0` a metal of 0.5 is a gem and a hair of 0.5 is fur. The clips `ride_idle`, `ride_walk`, `ride_trot` and
`ride_gallop` keep the beat of the unicorn's; `aim_draw`, `aim_hold` and `aim_release` key the upper body alone and lie over
them. The skirt falls by Blender's cloth simulation: another version of Blender may fold it a little otherwise.

## terrace-glider

Three lands to fly over, the glider and its pilot, from `terrace-glider/generate.mjs`. **Higgsfield** painted the pictures and
made the raw models, once; they lie under `terrace-glider/raw/`, and `raw/source.json` holds model, prompt, job and settings of
each. `raw/key-art.webp` is the picture the scene is built after, the `ref-*.webp` are what the raw models were made from; no
asset is cut out of them. No generator calls Higgsfield. The lands themselves are no asset: `src/demos/terrace-glider/lands.ts`
are three functions.

`generate.mjs` closes the pictures into tiles, their ends faded into each other over 4 % of a side, and runs two scripts in
Blender 5.3: `blender_things.py` models the glider, the turbine, the mirror, the pylon and the wreck out of tubes and blocks with
vertex colours, and brings the generated models to size, thins them and shrinks their pictures; `blender_pilot.py` takes the
rigged pilot with the clip it came with, adds the second one of `pilot-idle.glb` and three poses of its own. `--skip-render`
reuses their output in `.render-cache/`. The generator checks the nodes, the clips and the weight of each `.glb`.

| file | what |
| --- | --- |
| `rock.webp`, `crop.webp`, `wall.webp` | 1024², tiles on both axes: orange strata, leaves from straight above, a dry-stone wall |
| `facade.webp` | 1024², a tile of 4 × 4 bays of a house front, 16 m a side in the demo |
| `roof.webp` | 512², one roof of 16 × 16 m with its parapet |
| `sky.webp` | 3072 × 1280, the sky from the horizon at its lower edge up, a tile across; laid twice around |
| `dust.webp`, `dust.json` | 512², TexturePacker hash: `dust-1` … `dust-4`, 256² each |
| `glider.glb` | `frame` with vertex colours and `cloth`, whose uv is in metres; the nose at +z, 9.6 m from tip to tip. `Craft.ts` draws the shadow of the wing from the formulas of `edge()` and `chord()` |
| `pilot.glb` | the courier, 1.8 m, facing +z, a picture of 1024²; the clips `idle` and `run`, and as poses `fly` (prone, the hands on the bar of the glider), `fall` and `land` |
| `things.glb` | a node each, its foot at the origin: `turbine` and its `rotor`, `mirror`, `pylon`, `husk`, `tower`, `farm`, `pine`, `cypress`, `cabin` |

## drowned-district

One flooded street in three ages, from `drowned-district/generate.mjs`. Every picture and every model comes from
**Higgsfield**, made once; the curated results lie under `drowned-district/raw/` beside a `source.json` with the model,
the prompt, the settings and the job of each. The generator scales them, closes the ground into tiles, cuts the plants
off their paper and the splashes off their black, and shrinks the pictures inside the models; it calls neither Higgsfield nor Blender. The towers are no
asset: `src/demos/drowned-district/City.ts` builds them. `key-neon`, `key-dead` and `key-solar` in `raw/` are the key
pictures the demo was built towards; the page does not load them.

| file | size | what |
| --- | --- | --- |
| `walls-neon.webp`, `walls-dead.webp`, `walls-solar.webp` | 2048 × 2048 | 4 × 4 cells of 3 × 3 m of a wall, seen straight on; the same cells in each age |
| `sky-neon.webp`, `sky-dead.webp`, `sky-solar.webp` | 3072 × 1180 | the skyline and its clouds, the same towers in each age; repeats along x, the horizon is the lower edge |
| `signs.webp` | 1536 × 1020 | eight neon signs side by side on black, invented shapes; `SIGN_COLUMNS` in `City.ts` holds their edges |
| `diver.webp`, `oarfish.webp` | 1024 wide | two holograms, light on black, to be added to the picture |
| `plants.webp` | 2048 × 1365 | 4 × 2 plants with alpha: above ivy, blossom, succulents and moss, which hang from the upper edge of their cell; below palm, fern, hibiscus and reeds, which stand on the lower one |
| `bed.webp`, `sand.webp` | 1024 × 1024 | tiles: cracked asphalt under drifts of sand, 7 m a tile, and the beach, 6 m |
| `sail.webp` | 1024 × 1024 | solar glass, painted in the lower left triangle |
| `barrel.webp` | 1024 × 512 | the side of a barrel, unrolled |
| `splash.webp`, `splash.json` | 1024 wide | TexturePacker hash, greys for a tint, each picture lying on its side, the foot at the left and the tips at the right: `sheet-1` … `sheet-4` and `jet-1`, `jet-2` of torn water, `drops`, `crown`, and `slime-1` … `slime-4`, which keep their ink |
| `skiff.glb` | 40 000 triangles, picture 2048 | the boat, its bow at −x, 1.9 units long |
| `pilot.glb` | 14 000 triangles, picture 1024 | the smuggler, facing +z, 1.9 units high, both hands before them |
| `car.glb` | 9000 triangles, picture 1024 | the wreck, its front at −x, 1.9 units long |
| `airship.glb` | 16 000 triangles, picture 1024 | the patrol, its bow at −x, 1.9 units long |

The cells of the walls, from the upper left: four lit windows, four dark ones, then concrete, pipes, ribbed metal, tiles,
louvres, posters, fuse boxes and paint. In every window the glass begins 12 % in from the left and 13.5 % up, and is
78 % wide and 73.5 % high; the demo sets it back in its frame.

## tall-grass

A suburb whose lawns nobody has mown for ten years, a scavenger who crosses it and the combers, which live in the grass, from
`tall-grass/generate.mjs`. **Higgsfield** painted the pictures and made the raw models, once; they lie under `tall-grass/raw/`,
and `raw/source.json` holds model, prompt, job, references and settings of each. `raw/key-art.webp` is the picture the scene is
built after; no asset is cut out of it, nor of the pictures of the houses, the wagon, the mower and the scavenger, which only the
raw models were made from. No generator calls Higgsfield. The models go through Blender 5.3: `blender_suburb.py`,
`blender_scavenger.py` and `blender_comber.py`, which take what they share from `relief.py` and the `kit.py` of `ash-drift`; the
pictures through sharp alone.

Units are metres, y up, ahead is +z. The page lights everything; the names of the materials tell it how: `plain` wears the vertex
colours, every other its picture.

| file | what |
| --- | --- |
| `sky-storm.webp` (6144 × 1092) | the ring of the horizon under the storm, all the way round: the last sun, 170° of it from the left edge on, the storm around the rest. The lower edge lies 1.6° below the horizon, the upper one 62.4° above it; the sun stands at 0.236 of the width |
| `sky-morning.webp` (3072 × 546) | the same ring on the morning after, one picture twice around |
| `asphalt.webp`, `burnt.webp` (1024 × 1024) | the broken street and burnt ground from straight above, without seams and without a light direction |
| `device.webp` (1100 × 616) | the case of the field device, with alpha: a blank screen, a dial without a needle, four blank buttons |
| `suburb.glb` | what stands out of the grass |
| `scavenger.glb` | the figure with its clips |
| `comber.glb` | the comber |

**The suburb.** Every node stands on y = 0 at the origin. `cottage`, `burnt-house` and `wagon` are raw models, turned to look
along +z, brought to their height and thinned; each has a far form, `cottage-far` and so on, with a sixth of the triangles.
`mower` has none. `tree` is a relief of its drawing whose branches lean ahead and back. `pole`, `fence` (2.5 along x), `swing`,
`hoop` and `letterbox` are built by the script.

**The scavenger** has the skeleton the model came with. The clips are worked out by the script as paths of the hands and feet.
The name of each ends in the metres of two steps, by which the page plays it as fast as the ground goes by, 0 on the spot: `idle@0`,
`walk@1.5`, `run@2.7`, `crouch@0`, `creep@1.05`, `push@1.2` with the hands on the bar of the mower, `throw@0`, `down@0`.

**The comber** is a relief of `raw/comber.webp`, 3.5 long and as narrow as a hand is long: the farther a place lies from the
outline, the thicker. Its shader moves it, by what the mesh carries: the red of `COLOR_0` is the stride of a leg, 0 at the hip to 1
at the foot, the green its beat in the gait, the blue how far up its quill a place lies; `TEXCOORD_1` is the hip the leg swings
about, ahead and up, in metres.

## ash-drift

A courier on a heavy electric motorcycle on a dead lake bed outside a neon city, from `ash-drift/generate.mjs`. **Higgsfield**
painted the pictures and made the raw models, once; they lie under `ash-drift/raw/`, and `raw/source.json` holds model, prompt,
job, references and settings of each. `raw/key-art.webp` is the picture the scene is built after; no asset is cut out of it, nor
of the pictures of the bike, the rider, the drone and the barge, which only the raw models were made from. No generator calls
Higgsfield. The models go through Blender 5.3 (`blender_bike.py`, `blender_rider.py`, `blender_world.py`, what they share in
`kit.py`), the pictures through sharp alone.

Units are metres, y up, ahead is +z. The page lights everything; the names of the materials tell it how: `painted` and `courier`
wear their picture, `plain` the vertex colours, `glow_volt` and `glow_white` shine.

| file | what |
| --- | --- |
| `sky.webp` (6144 × 1092) | the ring of the horizon, all the way round: the city, 150° of it in the middle, the waste around the rest. The lower edge is 1° below the horizon, the upper one 63° above it; the picture closes at its left and right edge |
| `ash.webp`, `mud.webp`, `snow.webp` (1024 × 1024) | the three grounds from straight above, without seams and without a light direction |
| `reeds.webp`, `reeds.json` | TexturePacker hash: `reed-wide`, `reed-tall`, `reed-broken`, `reed-cattail`, `reed-plume`, `reed-stalks`, the foot in the middle of the bottom edge |
| `fx.webp`, `fx.json` | TexturePacker hash, white and grey for a tint: `dust-0` … `dust-7`, `clod`, `shard`, `drop`, `spark` |
| `bike.glb` | the motorcycle, 2.95 long, its wheels on y = 0 |
| `rider.glb` | the courier, seated in the space of the bike |
| `world.glb` | the barge and the hunter |

**The bike.** `body` is the raw model without its wheels; `wheel_front` and `wheel_rear` are built by the script, 0.88 in
diameter, their origin in the hub, and turn about x. `tail_lamp` spans the end of the deck, `head_lamp` the nose.

**The rider** has the skeleton the model came with, `Hips` to `Head`, and five clips of one pose each, for blending: `ride`,
`left` and `right` for the curves, `tuck` for the boost and `air`, standing on the pegs. In all of them the hands lie on the
grips and the boots on the pegs. The fingers are rolled in by the script. The red of `COLOR_0` says how loose a strand of hair
is, 0 at the scalp to 1 at the tips.

**The world.** `barge` is 15 long and stands on y = 0; its deck climbs along +z from the ground to 3.5 at the bow, 4.5 wide
between the stripes, and the railing at the bow is cut off for whoever takes off there. `drone` is the body of a hunter with its
origin in the middle, the empties `hip_front_left`, `hip_front_right`, `hip_rear_left` and `hip_rear_right` its joints.
`leg_upper` and `leg_lower` are the pieces of a leg, one unit long along +z from their origin, to be stretched from joint to joint.

## long-shadows

A plain at the last hour of the day, what people left standing on it, somebody who still walks there and the dead who
follow, from `long-shadows/generate.mjs`. **Higgsfield** made the pictures and the raw models once — GPT Image 2.6 the
key art, the wreck, the poster and the surfaces, Nano Banana 2 the figures, Meshy's `multi_image_to_3d` the five models
with their bones —; they lie under `long-shadows/raw/` with prompts, jobs and settings in `source.json`.
`raw/key-art.webp` is the picture the page was built towards. The generator needs Node, sharp and Blender 5.3: `paint.mjs`
takes the colour out, `blender_structures.py` builds the structures, `blender_figures.py` teaches the figures to walk.

Nothing carries a light or a cast shadow. The pictures are greys, 0 ink to 1 paper; what is redder than it is blue is
the accent, which the page paints in its own vermilion. Units are metres, y up.

| file | what |
| --- | --- |
| `ground.webp` (1024²), `road.webp` (512²) | tile both ways: dead grass from above; asphalt without its large patches, which would show how often it comes again |
| `brush.webp` (1024²) | tiles both ways: the strokes of a nearly dry brush along u. The page frays the edge of every shadow with it |
| `clouds.webp` | tiles along u: torn clouds as ink on paper |
| `plants.webp`, `plants.json` | TexturePacker hash: `grass-1` … `grass-6`, 440 px high, `thistle`, `reed`, `umbel`, `dock` and `teasel`, 360 px; the foot in the middle of the bottom edge, the stalks ending at heights of their own |
| `structures.glb` | everything that stands, see below |
| `survivor.glb`, `suit.glb`, `dress.glb`, `hood.glb` | the figures, see below |

**The structures.** Every hole light falls through is geometry, since a `GroundShadowMap` lays the mesh flat whatever its
material: the lattices are single struts, and the poster is left out where its paper is torn. Each node stands at its own origin
with its foot on y = 0. The materials `steel`, `sheet`, `bark` and `rock` are bare names the page dresses in ink, with
`COLOR_0` as the lightness of a part; `poster` (`MASK`) and `car` carry their pictures.

| node | height | what |
| --- | --- | --- |
| `pylon` | 26.5 | the arms along x, the whole leaning towards +x; `tips` in its extras are the four places a wire hangs from, x, y and z of each |
| `tower` | 25.2 | the water tower, its tank stove in |
| `billboard` | 10.8 | 15 m wide, reads towards +z |
| `windpump`, `windwheel` | 10.8, 4.1 | the wheel lies about its hub, which sits at (0, 9.8, 0.55) of the pump, and turns about z |
| `fence` | 1.4 | six posts over 10 m along x and what is left of the wires, its middle at the origin: a piece for every 12 m |
| `car` | 1.4 | 4.3 m along x |
| `tree_a`, `tree_b`, `tree_c` | 12.6, 7.6, 4.1 | dead wood |
| `rock_a`, `rock_b` | 1.0, 0.5 | cut faces |

**The figures** face +z, 1.8 m tall, their soles on y = 0 in every pose. The clips are keyed at 24 a second, one key a
pose: `stand` (16 poses), `walk` (16) and `run` (12) of the survivor, `shamble` (10) of the others. The extras of the
figure hold `<clip>_stride`, how far the soles carry it in one turn. The page takes the poses out one by one and shows each
as a mesh of its own (`src/demos/long-shadows/poses.ts`).

## dead-mile

An endless highway through a dead country, from `dead-mile/generate.mjs`: a car, wrecks and the dead out of models by
Higgsfield, everything else along the road modelled by code and dressed in painted sheets, two grounds, and painted
cut-outs. Three steps:

- **Higgsfield**, once and never in the build: `raw/key-art.webp`, the picture the scene works towards and the
  reference of all others, the design pictures `raw/concept-*.webp`, the painted sheets, and the five models, which
  `blender_reduce.py` welded, turned, scaled to metres and thinned out from 1.5 million triangles to `raw/*.glb`. Model,
  prompt, references, settings and job of each are in `raw/source.json`.
- **`paint.mjs`** packs walls, posters and signs into the two sheets of the props and has the grounds repeat;
  **`cutouts.mjs`** finds the things on the painted sheets, cuts them out and packs them.
- **Blender** builds the props on those sheets (`blender_props.py`) and works on the models (`blender_vehicles.py`): it
  takes the wheels off the car, paints the smeared slogan on the far side of the bus over, and puts the dead on a
  skeleton with two clips. `--skip-render` reuses what lies in `dead-mile/.render-cache/`.

Units are metres, y up; every prop stands with its foot at its own origin and faces +z. No colour carries the sun.

| file | what |
| --- | --- |
| `car.glb` | `body` and `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, each about its hub, which is the place of its node; the nose along +z |
| `wrecks.glb` | `sedan`, `pickup`, `bus`, the nose along +z; the slogan of the bus on its +x side |
| `dead.glb` | `rig` with the skinned mesh `dead`, 1.88 m, and the clips `stand` (4 s) and `shamble` (1.6 s, a pace of 0.72 m/s) |
| `props.glb` | the props below; materials `walls` (opaque), `prints` and `neon` (`MASK`, one picture), `glow` (no picture) |
| `dirt.webp`, `asphalt.webp` | 1024², tiles on both axes; the page takes the green of the one and the red of the other for the pattern and colours it itself |
| `scrub.webp`, `scrub.json` | TexturePacker hash: `bush-1` … `bush-4`, `tuft-1`, `tuft-2`, `tumbleweed`, `tree`, `cactus`, `rocks-1`, `rocks-2`, `post`, the foot at the bottom edge |
| `horizon.webp`, `horizon.json` | TexturePacker hash: the clouds `dark-1` … `dark-5` and `pale-1` … `pale-3`, the rocks `mesa`, `buttes`, `needle`, `table`, `steps`, `arch` |
| `dust.webp`, `dust.json` | TexturePacker hash: `dust-1` … `dust-8`, the odd ones low and wide, the even ones tall |
| `device.webp` | 900 × 673, the housing of the field display; its screen is a hole from (145, 177), 609 × 322 |

`COLOR_0` of a prop is a tint per part and the shade at its foot and below its edges. `neon` is for what glows by its
green, `glow` for what shines all over.

| node | width × height × depth | what |
| --- | --- | --- |
| `station` | 16.3 × 10.7 × 16.4 | the roof over two pumps about the origin, the shop behind it at z = −8.4, the sign on top |
| `motel` | 30.1 × 6.9 × 9.3 | two floors behind a gallery, the stairs at +x |
| `motel_sign` | 5.7 × 8.9 × 0.7 | |
| `water_tower` | 8.9 × 22.3 × 9.1 | |
| `billboard` | 12.8 × 11.3 × 4.5 | the frame; `poster_0` … `poster_5` are the pictures for it, set down at the same place |
| `pole` | 2.5 × 9.5 × 0.4 | a telephone pole; its wires are tied at (±1.05, 8.77, 0.14) and (0, 9.49, 0) |
| `siren` | 2.2 × 10.2 × 2.9 | |
| `lamp` | 0.5 × 8.1 × 3.3 | the arm along +z |
| `road_sign` | 1.7 × 3.8 × 0.1 | |
| `shack` | 6.3 × 5.5 × 5.2 | |
| `rock_a`, `rock_b`, `rock_c` | up to 6.5 × 4.5 × 4.6 | blocks with pieces cut off, few and large faces |
| `barrier`, `barrels`, `drum`, `tyres`, `crate`, `fuel` | up to 3.2 wide | |

## rope-bridge

| file | format | what |
| --- | --- | --- |
| `bridge.png` (128 × 256) + `bridge.json` | TexturePacker hash, untrimmed | segment textures and the parts of the bridge |
| `cave-back.png`, `cave-mid.png`, `cave-front.png` (512 × 288 each) | image | a dark cave in three parallax layers, back to front |

**Segment textures** — drawn along x, the segment's length; y runs across it. Every column equals
the one 32 pixels on (checked by the generator), so each 64 × 16 frame repeats along a segment
without a seam: `RepeatingTextureColor` with a 64 × 16 frame on a segment `length` long and
`thickness` thick repeats it `(length / thickness) / 4` times.

| frame | size | what |
| --- | --- | --- |
| `rope` | 64 × 16 | twisted hemp, rows 1–14 (an outline row at 1 and 14), three strands per 16 pixels |
| `chain` | 64 × 16 | iron links, one face-on and one edge-on per 32 pixels |
| `vine` | 64 × 16 | a thin stem with leaves, mostly transparent — hanging greenery |
| `saber-blade` | 64 × 16 | a light-saber blade in white: opaque core in rows 6–9, alpha falling off to the edges; colour it with `Tint` above 1 and bloom |

**Parts** — pixel art, outlined `#120c10`.

| frame | size | what |
| --- | --- | --- |
| `saber-hilt` | 32 × 12 | a chrome hilt, the emitter at the right end (x = 31), a red stud; the blade starts at the right edge |
| `plank-0`, `plank-1`, `plank-2` | 32 × 8 | weathered planks seen from the side, nail heads near both ends — a deck plank hangs between two rope points |
| `post` | 16 × 48 | a wooden post with rope wound round its top, standing on the bottom edge |
| `lantern` | 16 × 24 | a hanging lantern with pale cyan glass, its ring at the top |
| `mote` | 16 × 16 | a soft round glow in white, alpha only — lumafly particles, tinted |

**The cave** — 512 × 288 each, seamless horizontally, cool blue-black, no pixel-art outlines:
smooth shading at native resolution.

| layer | content | suggested scroll factor |
| --- | --- | --- |
| `cave-back.png` | opaque; deep blue haze brighter towards the middle, faint distant pillars, three pale light shafts falling from the upper left | 0.1 |
| `cave-mid.png` | transparent between; ceiling with stalactites down to y ≈ 120 and a floor from y ≈ 220, slate blue with a blue rim light `#4a6a9a` on the edges facing the open cave | 0.4 |
| `cave-front.png` | transparent between; near-black stalactites and rocks at the top and bottom edges, rim `#2a3a5a` | 0.8, or in front of the bridge |

## swaying-grass

| file | format | what |
| --- | --- | --- |
| `meadow.png` (128 × 256) + `meadow.json` | free-tex-packer JSON (hash), untrimmed | 18 plants of a night meadow |
| `meadow-back.png` (512 × 256) | image | the night behind the meadow, seamless horizontally |
| `meadow-ground.png` (128 × 24) | image | a strip of soil with a grass edge on top, seamless horizontally |

**`meadow.json`** is the layout free-tex-packer-core 0.3.9 writes with its "JSON (hash)" exporter:
the TexturePacker frame fields plus `"pivot": {"x": 0.5, "y": 0.5}` on every frame (a constant of
the exporter — *not* the plant's foot), `meta.app` `http://github.com/odrick/free-tex-packer-core`,
`meta.version` `0.3.9`, a numeric `meta.scale` of `1`, and the frames in packing order. The
generator packs the plants itself; the same images run through free-tex-packer-core give the same
fields, sizes and flags, only another packing.

Every plant is a separate image whose **foot is on the bottom row at x = ⌊width / 2⌋** (checked by
the generator) and which grows upwards — the base of `wave({weight: 'top'})`: anchor the quads at
the bottom centre. Pixel art, outlined `#08141a`, teal greens lit from the left.

| frames | size | what |
| --- | --- | --- |
| `blade-0` … `blade-5` | 9 × 24, 9 × 32, 11 × 40, 11 × 46, 13 × 54, 13 × 62 | single blades, tapering, bending left and right in turn |
| `tuft-0`, `tuft-1`, `tuft-2` | 20 × 20, 26 × 28, 32 × 36 | blades fanning out of one foot |
| `daisy` | 13 × 30 | white petals, yellow heart |
| `poppy` | 13 × 34 | a red cup |
| `bluebell` | 15 × 32 | three hanging blue bells |
| `glowcap` | 11 × 36 | a glowing cyan bulb on a stem — tint above 1 for bloom |
| `lumen-lily` | 15 × 40 | a glowing pink blossom with two leaves — tint above 1 for bloom |
| `reed-0`, `reed-1`, `reed-2` | 11 × 56, 11 × 64, 13 × 72 | cattails with a leaf |
| `fern` | 30 × 34 | two curling fronds |

**`meadow-back.png`** — a dithered night sky (deep blue to teal at the horizon), stars, a pale moon
at (400, 54), two rows of dark hills from y ≈ 125 with a lighter rim, fireflies over the lower half.
**`meadow-ground.png`** — soil with lighter stones, a wavy grass edge in the top 3–7 rows (clear
above it).

## ui-panels

| file | format | what |
| --- | --- | --- |
| `panels.png` (128 × 128) + `panels.json` | TexturePacker hash, **untrimmed** | 15 nine-slice frames |
| `panels.aseprite.json` | Aseprite hash | the same sheet as an Aseprite UI kit: one frame, one slice with `center` per panel |
| `panels.insets.json` | JSON | `{"<frame>": [left, top, right, bottom]}` — the insets of every panel |
| `icons.png` (64 × 128) + `icons.json` | TexturePacker hash | 18 item icons, 12 × 12 |
| `pixel-8.fnt`, `pixel-8.json`, `pixel-8.png`, `OFL.txt` | BMFont | the white 8 px font, identical to `sine-scroller/` |
| `portraits/knight.png`, `rogue.png`, `witch.png`, `wizard.png`, `ranger.png`, `barbarian.png` | image, 96 × 96 | anime portraits of a dungeon party, transparent background |

**Panels** — Tiny-Rogue-style pixel art, outlined `#14101a`, the outer corner pixels clear. Insets
are pixels of the frame, in the order of `NineSlice`'s `setSliceInsets(left, top, right, bottom)`.
Every panel is drawn from a cross-section, so its edges are the same along their length (checked
by the generator): stretched, nothing smears. Decorations sit in the corners only.

| frame | size | insets (l, t, r, b) | what |
| --- | --- | --- | --- |
| `panel-stone` | 24 × 24 | 8, 8, 8, 8 | stone frame with gold rivets, dark hollow inside `#1e1a26` — inventories, the main window |
| `panel-wood` | 24 × 24 | 7, 7, 7, 7 | wooden frame with nails, dark wood inside — shops, chests |
| `panel-parchment` | 24 × 24 | 6, 6, 6, 6 | parchment, light inside `#f2e6c6` — quest text, maps; write on it with a dark tint |
| `panel-dark` | 24 × 24 | 5, 5, 5, 5 | near-black `#120e1a`, thin gold trim, ruby corners — dialogue boxes |
| `button-up`, `button-hover`, `button-down` | 24 × 16 | 4, 4, 4, 4 | a raised brass button, lit, pressed (bevel turned round — move its label 1 px down) |
| `slot` | 20 × 20 | 4, 4, 4, 4 | a sunken inventory slot; a 12 × 12 icon fits its 12 × 12 middle |
| `bar-frame` | 32 × 10 | 3, 3, 3, 3 | the frame of a bar; its 26 × 4 inside is the empty bar `#0e0c14` |
| `bar-fill-red`, `bar-fill-blue`, `bar-fill-green` | 8 × 4 | 0, 1, 0, 1 | the fill of a bar: a light top row, a dark bottom row; stretch to the bar's inside (4 high) |
| `portrait-frame` | 40 × 40 | 6, 6, 6, 6 | a gold frame with ruby corners, **clear inside** — lay it over a portrait |
| `tooltip` | 16 × 16 | 3, 3, 3, 3 | a small dark box — tooltips, labels, damage numbers |
| `divider` | 32 × 5 | 5, 0, 5, 0 | a horizontal gold rule with studs at both ends; stretch in x only |

**`panels.aseprite.json`** follows Aseprite's json-hash export of a UI kit drawn on one canvas:
`frames` holds one frame `"panels 0.aseprite"` covering the whole 128 × 128 sheet (100 ms, no
tags); `meta.slices` holds one slice per panel, named like its frame, with a single key at frame 0
whose `bounds` is the panel's rect in the sheet (the same as its `frame` in `panels.json`) and
whose `center` is the stretchable middle relative to `bounds`: `{x: left, y: top, w: width − left
− right, h: height − top − bottom}`. The insets follow as `left = center.x`, `top = center.y`,
`right = bounds.w − center.x − center.w`, `bottom = bounds.h − center.y − center.h`.

**Icons** — 12 × 12, outlined `#1a1220`: `icon-sword`, `icon-axe`, `icon-shield`, `icon-helmet`,
`icon-potion-red`, `icon-potion-blue`, `icon-potion-green`, `icon-key`, `icon-coin`, `icon-gem`,
`icon-scroll`, `icon-bomb`, `icon-heart`, `icon-skull`, `icon-ring`, `icon-book`, `icon-torch`,
`icon-apple`. Drawn as text in `ui-panels/icons.mjs`.

**Portraits** — 96 × 96 RGBA, the head and shoulders, background removed; illustrations, so
`linear` filtering suits them (also when `DynamicAtlas` packs them at run time). Painted with
ComfyUI (WAI-illustrious-SDXL v17, then BiRefNet) and curated; the sources are
`ui-panels/raw/<name>.webp` (512 × 512) and `ui-panels/raw/source.json` records prompt, seed,
workflow, model and sampler of each. The generator cuts a square around the head (`PORTRAITS` in
`ui-panels/generate.mjs`) and resizes it with lanczos3.

| file | who |
| --- | --- |
| `knight.png` | a silver-haired female knight in plate armour |
| `rogue.png` | a hooded rogue with a red scarf and a smirk |
| `witch.png` | a witch with a wide purple hat and glowing eyes |
| `wizard.png` | an old wizard with a long white beard and a blue hat |
| `ranger.png` | a blonde elf ranger with a braid |
| `barbarian.png` | a red-haired, horned barbarian, grinning |

## boomer-shooter-corridor

| file | format | what |
| --- | --- | --- |
| `stalker.png` (1024 × 512) + `stalker.json` | TexturePacker hash, untrimmed | the enemy, 80 frames of 64 × 64: 10 poses × 8 views |
| `wall.png`, `floor.png`, `ceiling.png` (64 × 64 each) | image | corridor textures, seamless in both directions |
| `door.png` (64 × 96) | image | a blast door |
| `signs.png` (256 × 128) + `signs.json` | TexturePacker hash | six neon signs |

**The stalker** — a hunched cyber-mutant in the neon look of Anno: Mutationem: violet armour, a
glowing cyan visor, magenta neon strips, a gun for a right arm, a claw and a fleshy pink growth on
its left shoulder (the asymmetry tells the views apart), cyan rim light on its left edges and
magenta on its right. Built from primitives in `boomer-shooter-corridor/blender_render.py` and
rendered headless in Blender (Cycles) as a G-buffer — camera-space normal and material id per
pixel — at 256 × 256, orthographic, 2.6 m across the frame, the camera looking down 8°. The
generator shades it in four bands lit from the upper left, lets the most frequent shade of each
4 × 4 block win (no blended colours) and outlines it in `#0a0612`. Glowing parts: visor and thigh
strips `#3ad8ff`, neon `#ff2ab8`, muzzle flash `#ffb030`.

Frame names: **`stalker_<anim>_<view>_<frame>`**.

| anim | frames | suggested timing |
| --- | --- | --- |
| `idle` | 0–1 | 400 ms each, `pingpong` — breathing |
| `walk` | 0–3 | 150 ms each, loop |
| `attack` | 0–1 | 0 aims (200 ms), 1 fires with a muzzle flash (100 ms) |
| `hurt` | 0 | one frame, recoiling — with `Flash` |
| `dead` | 0 | one frame, lying on its back |

**Views** — view *k* (0–7) is the camera *k* · 45° counter-clockwise, seen from above, from the
stalker's front: 0 its front (the gun arm points at the camera), 1 front-left, 2 its left side
(it faces screen-left), 3 back-left, 4 its back, 5 back-right, 6 its right side (it faces
screen-right), 7 front-right. That is the order of a right-handed turn about the up axis — in
three.js a rotation about +y, with yaw 0 facing +z. If a reader counts its views the other way
round, view *k* there is view (8 − *k*) mod 8 here.

**Order in `stalker.json`** — animation by animation (`idle`, `walk`, `attack`, `hurt`, `dead`),
inside one frame by frame, inside one frame the eight views 0–7. So
`FrameTable.fromAtlas(atlas, /^stalker_walk_/)` — the data texture `tableFrame()` reads;
`atlasFrameTable()` builds the `AtlasFrameTable` for uniform arrays — lists the walk as
`frame · 8 + view`: set `frameIndex = frame` and `tableFrame({views: 8})` reads entry
`frame · 8 + view`.

**Pivot** — every frame is 64 × 64 and untrimmed; the stalker stands at x = 32 with its soles on
row 62 and the outline below them on row 63, so the bottom centre of the frame is its foot
point: anchor (0.5, 1). The corpse of `dead` lies centred on x = 32 with its back on the ground.

**Corridor** — dark navy-violet metal, pixel art at 64 pixels a texture.

| file | what |
| --- | --- |
| `wall.png` | two riveted panels per 64 pixels, a teal pipe run in rows 40–45, a status display with lights |
| `floor.png` | a metal grating on an 8-pixel grid over the dark, a few magenta and cyan reflections |
| `ceiling.png` | panels and a white-cyan light strip in rows 29–34 running along x — `Tint` above 1 for bloom |
| `door.png` | a two-leaf blast door, a cyan lit seam, hazard stripes at the bottom, red locks; stands on its bottom edge |

**Signs** — glass tubes drawn from the 8 px font at 2×, the coloured tube with a pale core and two
rings of glow (alpha 150, 70, 25) on a clear ground; 24 pixels high. Tint above 1 and bloom make
them glow.

| frame | size | colour |
| --- | --- | --- |
| `sign-noodle` | 124 × 24 | magenta `#ff3ac8`, "NOODLE" and a bowl |
| `sign-bar` | 56 × 24 | cyan `#3ae8ff` |
| `sign-open` | 136 × 24 | green `#4aff8a`, "OPEN 24H" |
| `sign-exit` | 92 × 24 | red `#ff3a4a`, "EXIT" and an arrow |
| `sign-danger` | 104 × 24 | amber `#ffb030` |
| `sign-love` | 40 × 24 | pink `#ff6ab0`, "<3" |

## stage-masks

The art of the stage-masks demos, under `public/assets/stage-masks/<demo>/`. One build id,
`--only=stage-masks`, regenerates every demo of the series; `stage-masks/generate.mjs` calls the
generator of each. The series shares its look: a dark palette and one or two sickly accent colours
per demo, horror and strange things, crisp art at native resolution.

### without-director

"The wallpaper is watching", from `stage-masks/without-director/wallpaper.mjs`. Everything is
drawn from signed distance functions at the output resolution — analytic anti-aliasing, a bevel
from the gradient of the distance, a cast shadow from a second look-up — and no image is
painted by hand. The ordinary and the haunted versions share every shape, so the one lies exactly
over the other.

| file | size | what |
| --- | --- | --- |
| `wallpaper-plain.webp` | 1024 × 1024, opaque | one repeating tile of a flocked damask: bottle-green paper with a fine stripe and a tone-on-tone diaper, an ogee lattice of beaded double lines (half-drop), a palmette over an oval cartouche with volutes, acanthus and drooping leaves in cell 1, a rosette with sprigs in cell 2 at the corners; antique gold flock, lit from the top left, aged by brown stains. Tiles on both axes |
| `wallpaper-haunted.webp` | 1024 × 1024, alpha | the same tile gone wrong: the paper bruised and veined in violet, the flock turned to bone and skin, lidded eyes with lashes in the cartouche and the volute knobs, every rosette a face with two eyes and a mouth of pointed teeth. **The eyes are holes** (alpha 0 inside the almond, anti-aliased rim): a sclera and an iris drawn beneath show through them |
| `wainscot-plain.webp` | 1024 × 256, opaque | a mahogany wainscot, repeating along x: the moulded dado rail in rows 0–25, two raised and bevelled panels per tile between stiles, a skirting board in the last 22 rows |
| `wainscot-haunted.webp` | 1024 × 256, opaque | the same with a mould seeping down from the rail and two sets of four claw marks cut into the panels |
| `eye-parts.png` | 512 × 256, straight alpha | the sclera (0, 0, 256, 256) — an opaque, veined, lit ball that fills the square — and the iris (256, 0, 256, 256) — amber fibres, a green fleck ring, a dark limbus, a tall slit pupil and a highlight, clear outside the radius 0.96 of the half square |
| `eyes.json` | | every eye of one tile: `x`, `y` (the centre, tile units 0–1 from the top left), `rx`, `ry` (the radii of the almond, tile units) and `kind` (`big`, `scroll`, `face`); the two face eyes sit at the bottom corners and repeat at the top ones; `eyeParts` names the two rectangles of `eye-parts.png` and the iris radius |

### spotlight

"Ward C, 3:07 a.m.", from `stage-masks/spotlight/spotlight.mjs` with `svg.mjs` (the drawing kit),
`ward-c.mjs`, `laundromat.mjs` and `sprites.mjs`. The scenes are written as SVG — paths,
gradients, blurred shadows — and rasterised by sharp's librsvg at the output resolution; the
floors under them are shaded pixel by pixel in JavaScript (tiles, grout, linoleum, grime, the
depth of the water), and the north wall is mirrored into the water at its foot. No font is used:
the few letters are strokes of a font in `svg.mjs`. Both levels share one frame — 1200 × 640
units, origin in the middle, y up, 2 texels per unit —, the north wall from y = 175 to 275, the
south wall below y = −250, and the lamps at the same places (wall lamps at (−290, 232) and
(330, 232), a pendant at (70, −95)), so that the mask of the demo fits both.

| file | size | what |
| --- | --- | --- |
| `ward-c.webp` | 2400 × 1280, opaque | the flooded corridor of an asylum, top down with the north wall face on: pale celadon tiles with a dark border band, missing tiles in clusters, cracks, rust, sunken patient records, spilled pills and grease-pencil tally marks under green-black water; the wall in plaster and bottle-green tiles with a tide line, peeling paint, a rusty pipe, cell doors C-04, C-09 and C-12 (C-07 stands open on the dark), two caged lamps (unlit — the demo lights them), more tally marks and "3:07" scrawled on the plaster; an overturned wheelchair, a gurney with undone straps and a sheet sliding off, a fallen drip stand, a knocked-over chair, a mop bucket, a collapsed ceiling with a broken tube, a rusted drain |
| `laundromat.webp` | 2400 × 1280, opaque | an all-night laundromat in the same frame: checkered teal and cream linoleum with puddles, a row of dryers built into the north wall (clothes behind the glass, the one at x = −60 standing open with a sock over the rim), flyers above them, an island of ten top loaders (x −250…30, y −16…96), a folding table with towels and a tipped basket (x 230…370, y −70…−10), orange shell chairs, a wire cart, a "wet floor" sign, lint and coins, and fifteen socks that lead from the open dryer off into the dark, ever further apart |
| `sprites.png` | 1024 × 1024, straight alpha | the sprites, TexturePacker hash in `sprites.json`, untrimmed, 6 px apart, drawn at 2 texels per unit: `player` (a child in a yellow raincoat with a torch, facing +x), `eyes-pale`, `eyes-ember`, `eyes-three` (glowing eyes with slit pupils and a halo), `hand` (a huge drowned hand, blurred), `cage-pendant` and `tube-pendant` (the pendant of each level seen from above), `neon-wash` and `wall-tube` (white, for an additive tint: the neon "WASH" with a dead H, a fluorescent tube), `paper-a`, `paper-b`, `pill-bottle`, `glove`, `doll-head`, `id-band`, `sock`, `dryer-sheet`, `lint` (what drifts), `ripple` (a white ring), `shadow` (a soft round shadow) |
| `sprites.json` | | the frames of `sprites.png` |

### rift

"Deep Listening", from `stage-masks/rift/rift.mjs` with `kit.mjs` (the frame and the helpers; the
generic SVG kit is the spotlight's `svg.mjs`), `room.mjs`, `backdrops.mjs` and `sprites.mjs`. Every
scene is drawn as SVG in units of the stage — origin in the middle, y up, 2 texels per unit — and
rasterised by sharp's librsvg. The two rooms are drawn in three passes: an albedo pass multiplied
by a light map worked out per pixel in JavaScript (the desk lamp, the scopes, the dial and the
moonlight through the window of the night; the jellyfish beyond the window, the scopes and the
anemone of the deep, under a teal fog), an emissive pass laid over it unlit, and a glow pass added
as light. No font is used. Both rooms share every shape and one frame — 1200 × 640 units — with the
window opening at x 42…418, y −28…213 (mullions at x 167 and 293), the floor at y = −210, the desk
top at y = −78, the three scope screens of 66 × 50 units at (−265, −14), (−165, −14), (−65, −14),
the reels at (−522, 124) and (−398, 124), the desk lamp's bulb at (150, −14) and the dish (the
jellyfish) at (262, 66), so that the demo's overlays fit both.

| file | size | what |
| --- | --- | --- |
| `room-night.webp` | 2400 × 1280, alpha | the control room of a radio-telescope station at night, side on: two racks at the left (a reel-to-reel deck — the reels are sprites —, two lit VU meters, a receiver with a lit dial, a patch bay with cables, a chart recorder), a desk with three oscilloscopes (dark glass with a graticule; the demo draws the traces), a speaker, a mug of cold coffee, a stack of fanfold printout spilling to a heap on the floor, a green desk lamp, headphones; a swivel chair with a cardigan, a filing cabinet with a thermos and a radio, a corkboard of printouts (one peak circled in red), a clock at twenty to four, a framed photo of the dish, a fluorescent fixture that is off; warm amber light. **The panes of the window are see-through** (a faint reflection on the glass) |
| `room-drowned.webp` | 2400 × 1280, alpha | the same room drowned: the colours turned to teal, algae hanging from the ceiling, barnacles on racks, scopes and desk, sand drifted over the floor with ripples and shells, the holdfasts of the kelp (the strands are sprites), violet coral and sponges on the chair, a starfish on the middle scope, an anemone in the mug, a fungus glowing in the lamp's shade, specks of light living on the walls, a fish skeleton; the window shattered, a few shards in the frame, see-through |
| `sky.webp` | 840 × 570, opaque | behind the night window (x 20…440, y −50…235 in units): a clear sky with the Milky Way and a thin moon, low hills, a far dish, the big dish tilted up to the left with its feed horn at (224, 151) — the demo blinks a red light there —, a service hut with one lit window |
| `deep.webp` | 840 × 570, opaque | behind the drowned window, the same rectangle: dark water lit from above with shafts of light, a glow where the jellyfish hangs, low rocks, the overgrown pedestal of the dish, marine snow, a murk that moves in clouds |
| `sprites.png` | 2048 × 1332, straight alpha | the sprites, TexturePacker hash in `sprites.json`, untrimmed, 6 px apart, drawn at 2 texels per unit: `reel-night`, `reel-drowned` (84 units, a flange with three windows over a pack of tape; the second grown over), `jelly-bell` (the jellyfish's bell, translucent cyan, four glowing gonads, a rim of lights), `jelly-arms` (its frilled oral arms and long tentacles, hanging from the top edge), `leviathan` (650 × 230 units, swimming left: an eel's length of body under a ragged frill, needle teeth, one pale eye, two rows of lights), `kelp-a` … `kelp-d` (strands rooted at the bottom middle), `fish`, `bubble`, `glow` (a soft white radial glow for additive tints) |
| `sprites.json` | | the frames of `sprites.png` |

### found-footage

"Found Footage", the art of the demo `stage-masks-shared`, from
`stage-masks/found-footage/footage.mjs` with `birch.mjs`, `props.mjs` and `ground.mjs`. (The
directory is not named after the demo: `shared/` is kept for art several demos use.) The birch
trunks are shaded pixel by pixel in JavaScript — a cylinder lit from the camera, bark noise,
lenticels, black patches, the chevrons where branches fell off, a fissured base with moss — over
twigs drawn as SVG, and the carvings are SVG strokes turned into a cut with a lit and a dark lip.
The props and the litter of the floor are SVG rasterised by sharp's librsvg. Everything is drawn at
2 texels per unit in neutral greys: the demo tints it to the green of a camcorder's night shot. No
font is used.

| file | size | what |
| --- | --- | --- |
| `sprites.webp` | 2048 × 1558, straight alpha | the sprites, TexturePacker hash in `sprites.json`, untrimmed, 6 px apart, loaded upright (`flipY = false`): `birch-a` … `birch-e` (1240 px tall — 620 units —, 200 to 260 px wide, the trunk standing on the bottom edge of the frame with its root flare; `birch-a` carries a carved spiral, `birch-b` nothing, `birch-c` an eye with rays, `birch-d` tally marks over a cross, `birch-e` a circle crossed by a stroke and three bars, each at 42 % of the height from the top), `tent` (260 × 150 units: a dome tent whose pole snapped, sagging to the right, the door unzipped on the black inside, three tears in its side, guy lines and a boot; standing on the bottom edge), `figure` (40 × 120 units: a thin pale figure with arms to its knees and a tilted head, standing on the bottom edge), `eyeshine` (20 × 10 units, two white points with a glow, for an additive tint), `bracken`, `bramble`, `grass` (220 × 150 units each, undergrowth rooted at the bottom middle) |
| `sprites.json` | | the frames of `sprites.webp` |
| `ground.webp` | 2048 × 400, straight alpha | the forest floor, 1024 × 200 units, repeating along x: far at the top, near at the bottom; dark loam, dry leaves and twigs that grow towards the bottom, a trodden path across the middle, a fringe of grass at the top that thins into transparency. Loaded with the default `flipY` and `RepeatWrapping` along x: the demo scrolls each row of it at the speed of its depth |

### frozen

"The Moth Chapel", the art of the demo `stage-masks-frozen`, from `stage-masks/frozen/frozen.mjs`
with `rose.mjs` (the window), `room.mjs` (the séance), `sprites.mjs` (faces, planchette, moths) and
`letters.mjs` (the capitals and digits of the talking board as strokes; no font is used). Units of
the stage throughout: the middle of the rose is the origin, y up, 2 texels per unit, every image
loaded upright (`flipY = false`, t from the top).

The rose is one classifier — for every point the pane it lies in, or stone — worked out at 4
points per unit: an eye in the middle (r < 92: a slit pupil, twelve iris wedges, two whites, six
lids), a stone ring, eight petals (r 103 … 196, each a pointed arch with a moth pointing at the eye:
body, forewings and their tips, eyespots, hindwings, four ground panes, two spandrels), a stone
ring, sixteen lancets (r 206 … 296, two lights, a roundel with a small eye, a tip, two spandrels),
stone from r 298. One exact distance transform of the borders between the regions gives the lead
(1.9 units either side of a border), the edges of the glass and the bevels of the stone. The
grisaille — iris fibres, lashes, wing veins, antennae, vines, trefoils — is SVG, rasterised and
taken off the glass's alpha.

| file | size | what |
| --- | --- | --- |
| `glass.webp` | 1280 × 1280, lossless, straight alpha | the glass of the rose over x, y in ±320 units: **red** how much amber it carries, **blue** how much violet, **alpha** how much light it lets through — the painter's matt darker towards the lead, streaks of its own in every pane, the grisaille, 0 under the lead and on the stone. Green is 0. Read as data (`NoColorSpace`) |
| `panes.png` | 1280 × 1280, RGBA | the id of the pane under every texel, little-endian over red and green (`id = r + 256 g`), 0 for stone; sampled with `NearestFilter` and no mipmaps. The border between two ids runs in the middle of the lead, where the glass is clear of light |
| `window.json` | | `texelsPerUnit`, `extent` (320), `stoneRadius` (393, where the wall of the demo takes over) and `panes`: the 253 panes (21 of the eye, 120 of the petals, 112 of the lancets), each with its `id`, `ring` (`eye`, `petal`, `lancet`), `sector`, `part`, the `kind` of its glass (`clear`, `quarry`, `mist`, `pale`, `amber`, `ruby`, `violet`, `dusk`), its box `x0`, `y0`, `x1`, `y1` reaching 2.9 units over the lead, its middle `cx`, `cy` and its `area` in square units |
| `frame.webp` | 1600 × 1600, straight alpha | the stone and the lead over ±400 units, by moonlight from the top left and warmed by the glow of the glass: the tracery between the panes with chamfered edges, the mouldings from r 298 (a chamfer, a hollow, a roll, a fillet, a splay), 24 voussoirs to r 393 with chipped joints, grime running down, lichen on what faces up; rounded lead along every border between two panes. Clear on the glass and outside r 393.5 |
| `room.webp` | 1280 × 1280, opaque | the séance over ±320 units, seen from the window high in the west wall: flagstones in perspective, the apse with a fresco of a saint with moth wings, a halo and scratched-out eyes over *VIGILATE*, the pale scar of a crucifix, a boarded window, two iron candle stands; the medium in her tall chair, the widower on the left, the sister on the right, the nephew with his back to the window, all without heads; a round table under a black velvet cloth with a gold fringe, a talking board, three candles without flames. Lit per pixel by the five flames |
| `room.json` | | the layout the demo reads: `table`, `board` with its `marks` (the room position of every letter and digit, of `YES`, `NO` and `GOOD BYE`), `lens` (where the planchette's lens sits on its sprite), `candles` and `stands` (the foot of each flame and its size), `heads` (where each sphere goes, its radius, its face, its yaw and pitch at rest) and `lights` |
| `sprites.webp` | 1080 × 612, straight alpha | the sprites, TexturePacker hash in `sprites.json`, untrimmed, 6 px apart: `face-medium`, `face-widower`, `face-sister`, `face-nephew` (528 × 256: an equirectangular map of a whole head, 512 texels for 360°, the face in the middle, the crown on the top row, the neck on the bottom one, with 8 texels of the far side of the seam on each side), `planchette` (84 × 68, a heart of dark wood pointing up with a brass-rimmed lens, its shadow baked in), `moth-pale`, `moth-dusk` (100 × 76, wings spread, the head up) |
| `sprites.json` | | the frames of `sprites.webp`, and `faceMap` (`width` 512, `height` 256, `wrap` 8) |

### matte-ink

"The Inkwell Séance", the art of the demo `stage-masks-matte-ink`, from
`stage-masks/matte-ink/matte-ink.mjs` with `house.mjs` (the photograph), `title.mjs` and
`letters.mjs` (the lettering; the art-deco capitals are rectangles, polygons and sampled elliptic
rings — no font is used) and `hall.mjs` (the level and the eye parts). Units of the stage
throughout: origin in the middle, y up, 2 texels per unit; the two scene images cover x in ±600,
y in ±320 units, every image is loaded with the default `flipY`.

| file | size | what |
| --- | --- | --- |
| `house.webp` | 2400 × 1280, opaque | the photograph of the title card, monochrome in a cool silver tone: a gothic house (a tower with a lit window, a hip roof with a front gable and a round window, boards, broken panes, a hanging shutter, a porch with the water up to its railing) standing in a flooded marsh, two tree lines going under in the fog, bare trees in the water, reeds and cattails in front, a moon at (400, 200) in a halo, the whole scene mirrored in the water below y = −160 and broken by ripples, mist lying on the waterline. Each silhouette layer is SVG, laid into the fog at its own depth; sky, mist, water and the vignette are worked out per pixel, and a blur of 0.6 px softens it like a print. The grain and the flicker are the demo's |
| `title.webp` | 1920 × 480, straight alpha | 960 × 240 units: "THE" (cap height 30) between double rules with diamonds, "DROWNED HOUSE" (cap height 84) in chrome — a vertical gradient with the dark horizon of polished metal —, a dark outline and a soft drop shadow, a single rule with three diamonds under it, and a soft dark breath behind the letters |
| `prompt.webp` | 800 × 88, straight alpha | 400 × 44 units: "ENTER THE HOUSE" in small pale capitals between two diamonds |
| `hall.webp` | 2400 × 1280, straight alpha | the level: the hallway of the drowned house side on — a violet damask (an SVG pattern) stained up to an uneven tide line, soaked and greener below it, black mould in colonies, torn strips showing the plaster; a mahogany wainscot under a dado rail at y = −38 that goes on below the waterline (y = −150, the demo draws the water); a cornice at y = 252; an open door (x −42 … 82, top 178) onto a stair that climbs into a green glow; two dead gas sconces; four portraits in tarnished gilt frames, crazed and yellowed under old varnish — the patriarch (−384, 96), the bride (−168, 112, turned −4°), the twins (238, 100), the widow behind a veil (402, 94, turned 5°). **The eyes are holes** (alpha 0 inside each almond, anti-aliased): the demo draws the eyeballs under the wall |
| `eyes.png` | 128 × 64, straight alpha | the eye parts: a sclera (0, 0, 64, 64) — a yellowed, veined ball darker to its rim — and an iris (64, 0, 64, 64) — hazel fibres, a black pupil, a dark limbus, a highlight —, both round |
| `layout.json` | | `title`: `marshY` (the waterline of the photograph), `moon`, `litWindow` (the middle of the lit tower window), `titleSize` and `promptSize` (in units); `hall`: `texelsPerUnit`, `waterY`, `stairLight` (where the glow of the stair comes from), `sconces`, `door`, `eyes` (every eye: its middle `x`, `y`, the half extents `rx`, `ry` of its almond, the `rot` of its portrait in degrees and the `portrait`) and `eyeParts` (the two rectangles of `eyes.png`) |

### matte-threshold

"Sonar", the art of the demo `stage-masks-matte-threshold`, from
`stage-masks/matte-threshold/matte-threshold.mjs` with `trench.mjs` (the two pictures) and
`eyes.mjs` (the eye atlas). Units of the stage throughout: origin in the middle, y up, 2 texels
per unit; the two scene images cover x in ±600, y in ±320 units and are loaded with the default
`flipY`. Floor, walls, water, light and the body are worked out per pixel; the props and the sub
are SVG laid over them.

| file | size | what |
| --- | --- | --- |
| `survey.webp` | 2400 × 1280, opaque | the calm survey view down a deep-sea trench: rock walls with strata that close in towards the far end at (70, 74), open black water above, a floor of pale ooze with drifts and ripple marks, boulders, pebbles, sea pens, glass sponges and sea cucumbers (one seeded layout, far ones first), the research sub at (−262, 186) rim-lit by its own lamps with a warm viewport, its floodlight at the nose (−210, 168) pooling on the floor around (30, −150). The water swallows the far end; a soft shoulder, a vignette and a faint grain are baked in. The beam in the water, the marine snow and the lamp glows are the demo's |
| `thing.webp` | 2400 × 1280, opaque | the same view, the same props and light, and the thing: a vast pale body along the floor from out of frame on the left, across the pool of light and curving away into the dark of the far end — ringed in segments that crowd together with the depth, swelling and narrowing, bruised and wrinkled, wet highlights on its plates, half buried in drifts of ooze, casting a soft shadow away from the lamp; a dark crease where each eye sits and 86 crisp cyan parasites in clusters. The eyes themselves are the demo's sprites |
| `eyes.png` | 2048 × 64, straight alpha | one row of 16 cells of 128 × 64 texels: cells 0–7 the lids from shut to open (pale flesh fading out to the rim of the cell, folds, a row of pores, a dark wet eyeball in the almond), cells 8–15 the glow of the same frames (a cyan iris with a black slit pupil and a highlight, clipped to the almond; empty for the shut frame). The almond is 92 texels wide |
| `layout.json` | | `texelsPerUnit`; `VP` (the far end), `SUB`, `NOSE` (the floodlight, where the sonar sits), `POOL` (where the light pools) in units; `eyeFrames`, `eyeCell`; `eyes` (every eye from the near end to the tail: its middle `x`, `y`, the width `w` of its almond in units, the `rot` of the body there in radians and the `light` of the scene at it, for the tint of the lids) and `parasites` (`x`, `y`, radius `r` in units) |

### heat-haze

"Crematorium Window", the art of the demo `stage-masks-heat-haze`, from
`stage-masks/heat-haze/heat-haze.mjs` with `layout.mjs` (the window, the vent and the frames, shared
by both generators and written into `layout.json`), `outside.mjs` (the cemetery) and `interior.mjs`
(the room). Units of the stage throughout: origin in the middle, y up, 2 texels per unit; every
image is loaded with the default `flipY`. Each picture is two images: the outside, drawn behind the
glass, and the room, see-through at the glass. Sky, slope, wall, reveal and glass are worked out per
pixel; the things on the slope, the tracery, the lead, the urn, the flowers and the vent are SVG
laid over them.

| file | size | what |
| --- | --- | --- |
| `outside-snow.webp` | 1120 × 1060, opaque | x in ±280, y from −230 to 300 units: a cemetery on a slope that rises to a crest at about y = 40, at dusk after snowfall — an indigo sky with clouds, stars and a crescent moon in its halo, the sodium glow of a town beyond the crest; snow with drifts and a trodden path up the slope; headstones (round, gothic, crosses, slabs, obelisks) capped with snow on mounds of snow, an angel on a plinth at (−112, −62), firs laden with snow on the crest and two near ones, an iron fence along the crest, and a sodium lamp whose lantern hangs at (104, 6) and pools orange on the snow. One seeded layout, far things first, a weathered mottle on the dark things. The falling snow and the glow of the lamp are the demo's |
| `outside-ash.webp` | 1120 × 1060, opaque | the same place, the same graves in the same spots: a sky of smoke lit red from below, a dull sun behind it, ash on the ground with burnt patches and embers, ash on the graves, the firs burnt to their skeletons with embers at the broken ends of some branches, the lamp dead and cracked, and seven figures among the graves — long coats to the ground, arms hanging to the knees, a pale smear where a face should be, the red of the sky along their right edges. The falling ash and the rising embers are the demo's |
| `room-snow.webp` | 2400 × 1280, straight alpha | the room around the window: a wall of dark ashlar, bevelled and lit from below; a splayed reveal from the glass (half width 200, sill −165, springline 20, apex 250) to the face of the wall (half width 258, sill −207, apex 318); the front face of the sill slab; two lancets (middles at ±101, half width 91, apex 160) and a roundel at (0, 200) in stone tracery, rimmed with the cold light of the outside, lead cames across the lancets; a brass urn and a jar of dead roses on the sill; under it the cast-iron vent at (0, −246), half extents 110 × 15, glowing. The window's light is cold. The glass is alpha 0 but for frost feathering in from the edges of each pane and a faint reflection of the vent on the lower panes |
| `room-ash.webp` | 2400 × 1280, straight alpha | the same room, lit red through the window, the glass rimmed with soot that runs down the panes in streaks |
| `layout.json` | | `texelsPerUnit`; the frames `world` (the room images) and `outside` (the outside images); the window `glass`, `reveal` and `lancet` (`hw`, `sill`, `spring`, `apex`, the lancet with its middle `cx`), the `roundel` (`x`, `y`, `r`), the `vent` (`x`, `y`, `hw`, `hh`) and the `lamp` (`x`, `y`), in units |

### matte-3d

"Mirror, Mirror", the art of the demo `stage-masks-matte-3d`, from
`stage-masks/matte-3d/matte-3d.mjs` and `blender_bathroom.py`. Not drawn but **rendered**: Blender
builds a cramped antique bathroom from primitives and procedural materials and renders it with
Cycles twice, from one camera, so the two pictures lie exactly over each other. The camera looks
straight at the wall of the medicine cabinet and frames lower by a lens shift, not a tilt, so the
glass of the mirror is an exact rectangle in the picture and the mirror shows the room behind the
viewer by a real reflection. Cycles renders on a GPU when it finds one (OptiX, CUDA, HIP, oneAPI,
Metal) and on the CPU otherwise, with a fixed seed and OpenImageDenoise. The picture is the same on
every run, the bytes are not: a GPU schedules its samples a little differently each time, and two
renders differ by a few levels in a few pixels (a mean of 0.004 of 255) — an exception to the
byte-for-byte rule above. The PNGs land in `stage-masks/matte-3d/.render-cache/` (ignored by git),
and `--skip-render` reuses them. Units of the stage throughout: origin in the middle of the picture,
y up, 2 texels per unit, both images loaded with the default `flipY`. The shards, the panes and the
ouroboros of the mask are no asset: the demo builds them as meshes at run time.

| file | size | what |
| --- | --- | --- |
| `bathroom.webp` | 2400 × 1280, opaque | 1200 × 640 units: the bathroom at night, lit by two frosted globe sconces in a dim sodium orange on brass arms left and right of the cabinet; cream subway tiles with grey grout, crazed and grimy towards the floor, up to a bull-nose rail, above it a gloss paint gone sick green and peeling to the plaster; the cabinet of chipped white enamel with a chrome bead round its glass, the silver of the mirror lost in dark blooms creeping in from the rim; a glass shelf with a tumbler of toothbrushes, an amber pill bottle and a razor; a porcelain basin with two cross-handle taps. The mirror shows the empty room behind the viewer: a door ajar on a dark hallway, a towel on a hook, the tiles |
| `reflection.webp` | 2400 × 1280, opaque | the same room as the world inside the mirror: the sconces dying to a bruised red, a cold cyan light from below and from the hallway, the tiles wet and glossy, black water brimming in the basin and running down the tiles from under the cabinet, the shelf and the sink; in the mirror, in front of the lit door, right behind where the viewer stands, a tall woman in a grey nightgown with long black hair over her face, one eye showing, arms hanging too long — she stands behind the camera and is seen only in the reflection |
| `layout.json` | | `glass` (the rectangle of the mirror glass: `left`, `bottom`, `right`, `top`), `sconces` (the middle of each shade), `figureEyes` (where her two eyes show in the mirror of `reflection.webp`; the demo cracks the glass from between them) and `units` (`width`, `height` of the picture in units, `texelsPerUnit`) |

### flashlight

"The Crawlspace", the art of the demo `stage-masks-flashlight`, from
`stage-masks/flashlight/crawlspace.mjs` with `layout.mjs` (where everything lies, written into
`layout.json`), `kit.mjs` (a float RGBA layer in straight alpha, filled per pixel and with SVG drawn
in units with y up, a grain over everything, cut into tiles; dirt, wood and brick per pixel),
`back.mjs`, `mid.mjs`, `play.mjs` (the three painted layers) and `sprites.mjs` (the atlas). Units of
the level throughout: origin on the projection plane in the middle of the crawlspace, y up, the
floor at y = −150 at every depth; the images of the layers are loaded with the default `flipY`, the
atlas upright. The art is albedo, painted for a light that comes later: the demo lights it with the
flashlight and the moonlight of the vent, and nothing is lit in the images themselves. Each layer is
drawn at the texels per unit it has on the screen under the parallax projection (camera at z = 500,
2 pixels per unit on the plane) and covers the view at its depth wherever the camera goes (x within
±700, y within ±30); the view of `fit: 'cover'` is at most 960 × 540 units at any window shape, so
this holds from 4:3 to 21:9 and in portrait.

| file | size | what |
| --- | --- | --- |
| `back-0.webp`, `back-1.webp` | 2400 × 1620 each, opaque | the back layer at z = −400, x from −1600 to 1600 (left tile, right tile), y ±540, 1.5 texels per unit: the brick foundation wall from the dirt at y ≈ −150 to the sill plate at 175 — courses of 22 × 8 units, damp and white efflorescence at the foot, patches of grey parging, cracks — with a cast-iron vent at (560, 70), half extents 58 × 26, grass and the pale night behind its bars and rust weeping down from it; the ends of the joists every 110 units above the sill, cobweb between them, the underside of the floor boards above; dirt with pebbles below |
| `mid-0.webp` … `mid-2.webp` | 1840 × 1680 each, straight alpha | the middle layer at z = −180, x from −1380 to 1380 in three tiles, y ±420, 2 texels per unit: the girder (y 140–176) on brick piers at x = 0, ±600, ±1200, joists every 130 units on it, pink and yellow insulation sagging out of the bays and torn in some, a cast-iron drain at y = 104 with a hub every 300 units and the weeping joint at x = −260, a copper line with green bloom, a foil flex duct sagging from x = 140 to 1010 with a tear of fiberglass, cobwebs in the corners of the piers; on the dirt a rusted tricycle (x = −850), paint cans (380), a soft cardboard box (905), the puddle under the drip. Transparent between the dirt and the girder |
| `play-0.webp`, `play-1.webp` | 2400 × 1280 each, straight alpha | the layer the player crawls in at z = 0, x from −1200 to 1200, y ±320, 2 texels per unit: dirt from y ≈ −150 down, the ends of the joists every 160 units (y 160–255) with wire looping between them, the floor boards above; two wooden posts at x = −520 and 420, muddy little handprints up the second, higher than a child reaches; a teddy bear with one button eye (x = −122), a porcelain doll with a cracked cheek and one eye gone (790), a rocking horse (−640), building blocks (−900). Transparent between the dirt and the joists |
| `sprites.webp` | 2048 × 2086, straight alpha | the atlas, loaded upright (`flipY = false`): `player-0` … `player-3` (220 × 120 units at 2 texels per unit, a child in a parka too big for them crawling to the right with a red flashlight, the four steps of the crawl; the lens at (88, 4) from the middle of the frame, the ground 54 below it), `drawing-house`, `drawing-family`, `drawing-friend` (56 × 72 units at 3 texels per unit, wax crayon on aged paper with a red thumbtack: a house with something under it and a child with a light; the family and a tall grey thing at the edge; "MY FRIEND" with a backwards N, a pale long thing under the floorboards holding the child's hand), `eyes-pale`, `eyes-ember`, `eyes-three` (40 × 18 and 46 × 20 units, glowing almonds with slit pupils, drawn bright for additive blending), `drip` and `splash`, and the near things at 3 texels per unit — `near-post` (68 × 520, a dark weathered timber post with a split and an iron strap, its sides falling off to black, its outline feathered; painted per pixel), `near-cobweb`, `near-wires` (with an empty socket), `near-rubble`, `near-tuft` |
| `sprites.json` | | TexturePacker "JSON (Hash)" of `sprites.webp` |
| `layout.json` | | `cameraDistance`, `floorY`, `playerRange`, `cameraRange`; `layers` (`back`, `mid`, `play`: `z`, `ppu`, the frame `left`, `right`, `bottom`, `top`, `tiles` and the tile `images` left to right); the `vent` (`x`, `y`, `hw`, `hh`, on the back wall), `posts`, the `drain` (`y`, the x of the `drip`); `drawings` (frame, middle, tilt), `near` (frame, middle, `z`), `eyes` (where each pair waits in the dark below the level, beside a toy or a thing: `x`, `y`, `z`, frame); the `lens` of a player frame; `frames`, the size in units of every frame of the atlas |

### portal

"The Painting in the Hallway", the art of the demo `stage-masks-portal`, from
`stage-masks/portal/portal.mjs` with `kit.mjs` (the numbers of the hallway, a tiling value noise,
the float image), `hall.mjs` (wall, floor, doors, frame), `sprites.mjs` (the atlas) and `light.mjs`
with `blender_hallway.py` (the light on the floor). The hallway
is a box in units of the stage — x across (±180), y up (floor −200, ceiling 220), z along the
hallway — and the demo builds it from planes, so the wall, the floor and the doors are unlit
albedo: the demo lights the walls, the ceiling and the doors per pixel by its sconces, and the
floor by `floor-light.webp`. The patterns are worked out per pixel, 2 × 2 samples per
texel, over SVG rasterised by sharp's librsvg; the frame is a height field shaded in JavaScript. No
font is used: the door numbers are strokes of the spotlight's stroke font. The sky, the ridges, the
heath and the mist of the moor in the painting are no asset: the demo works them out per pixel at
run time.

The light on the floor is not worked out but **baked**: Blender builds the hallway as a real room at
a centimetre per unit — the floor, the walls with a skirting, a dado rail and a cornice in relief,
the ceiling, the far wall with the gilt frame and a brass picture lamp whose hood opens towards the
canvas, the three doors in their architraves, the ten sconces on brass arms, each a tulip of
glowing frosted glass in a cup — wearing `wall.webp`, `floor.webp` and `doors.webp`, so the walls
throw back light of their own colour. Cycles then bakes the diffuse light on the floor, direct and
indirect and without the floor's own colour, once for every lamp alone (4096 samples a texel, no
denoiser), so the demo can weigh each strip by the power its lamp has this frame and a lamp that
flickers takes its own light with it. The numbers of the scene — where the lamps and the doors
are — come from `kit.mjs` and are the ones `PaintingHallway.ts` places them by; whoever moves a
lamp there moves it here and bakes again. Nothing that stands on the floor stands out more than 0.8
units from the plane of its wall, where the demo draws it: the first texel of the light would lie
under it. `light.mjs` packs the bakes as the strips of one atlas, each over its own peak, and writes
the level each is given back with into `layout.json`: the sconces as baked, which lights the floor on
average as much as the light the demo worked out before (0.2 in the red with all ten at full
power), the picture lamp three times, the light under the door at 0.15 and cut off at 8 before
that — next to the slit it is a thousand times what it is two steps into the hallway. Cycles bakes
on a GPU when it finds one and on the CPU otherwise, with a fixed seed. As with `matte-3d`, a GPU
bake is the same picture, not the same bytes: two bakes differed in 9 % of the channel values of
the atlas, by 0.12 of 255 on average and by 10 at most, and gave the same `layout.json`. The bakes
land in `stage-masks/portal/.render-cache/` (ignored by git), and `--skip-render` reuses them.
`blender -b --factory-startup --python blender_hallway.py -- .render-cache --view` in
`stage-masks/portal/` also renders `view.png`, the hallway with every lamp lit as the demo's camera
sees it, for tuning the scene.

| file | size | what |
| --- | --- | --- |
| `wall.webp` | 512 × 1680, opaque | one strip of the side walls, 128 units along the hallway × 420 high at 4 texels per unit, the floor at the bottom, repeating along u: a walnut skirting (to y = −186), wainscot with one raised panel per repeat (to −66), a dado rail (to −56), flocked damask in bruise violet on a sheen ground in a half-drop repeat of 64 × 96 units with a seam every 64 and a water stain with tide lines running down from the cornice, mould near the rail, and a plaster cornice with dentils (from 186). Loaded with `RepeatWrapping` along u |
| `floor.webp` | 1440 × 1024, opaque | the floor across the whole width (x ±180) and 256 units along the hallway at 4 texels per unit, repeating along v: oak boards 14 units wide with a butt joint each, dust against the skirting; a runner (x ±98) with a black, navy and ochre border carrying a running key, an oxblood field with a navy medallion every 128 units and small crosses between, worn pale and threadbare down its middle. Loaded with `RepeatWrapping` along v |
| `floor-light.webp` | 1104 × 1608, opaque | the baked light of the floor, twelve strips of 180 × 800 texels in two rows of six, 2 texels of its own edge round each: `sconce-0` … `sconce-9` (as the demo counts its sconces: even on the left wall, odd on the right, two by two away from the far wall), `picture-lamp` and `door` (the light that comes out under the lit door, `door-17` on the right wall). A strip is the floor seen from above at 0.5 texels per unit: x across the whole width from left to right, the far wall at the top, 1600 units towards the viewer; beyond that the last row holds. sRGB, and times its `scale` it is the light the albedo of the floor is multiplied with. Loaded upright (`flipY = false`), `linear` and without mipmaps, which would run the strips into each other |
| `doors.webp` | 1064 × 1200, alpha | two doors with their architrave, 132 × 300 units each at 4 texels per unit, side by side 8 pixels apart (`door-13`, `door-17` in `layout.json`): a six-panel mahogany slab, a brass knob, escutcheon and keyhole, a brass number plate on the middle rail; the second has three groups of pale scratches low on the slab |
| `frame.webp` | 1180 × 1480, straight alpha | the gilt frame of the portrait, 236 × 296 units at 5 texels per unit: a carved moulding 38 units wide (an outer roll, a torus of acanthus, a cove, egg and dart, an ogee, an inner bead) round a hammered gilt spandrel and the oval sight of the canvas, `rx` 72 × `ry` 100 units — **clear**, anti-aliased, the demo's mask lies exactly there. Shaded from its own relief by a lamp above it, grime in the hollows, red bole where the gilding wore off the high points, a few chips down to the gesso |
| `sprites.png` | 2048 × 838, straight alpha | the atlas, TexturePacker hash in `sprites.json`, untrimmed, 6 px apart, loaded upright (`flipY = false`), each frame at the texels per unit given here: `sconce` (48 × 64 units, 4 — a brass wall sconce in profile, the wall at its left edge, a tulip of frosted glass), `picture-lamp` (130 × 44, 5 — the brass picture light over the portrait), `glow` (64 × 64, 1 — a soft white glow for additive tints); for the moor, lit by the moon from the upper left: `house` (300 × 234, 2 — a stone farmhouse with a slate roof and a chimney, a lean-to, five windows of which the lower left is lit with someone standing in it, a broken fence; its foot fades out), `walker` (34 × 84, 4 — a thin figure in a long coat, arms hanging, a pale face with two hollows), `tree` (260 × 300, 2 — a dead hawthorn bent by the wind), `stone-a` (40 × 92, 3), `stone-b` (58 × 62, 3 — standing stones with lichen), `heather-a` … `heather-c` (90 × 36, 4) |
| `sprites.json` | | the frames of `sprites.png` |
| `layout.json` | | `hall` (`floor`, `ceiling`, `halfWidth`), `wall` (the heights of its parts and its `period`), `floor` (`period`, `runner`), `floorLight` (`length`, how far the light reaches from the far wall in units; `size`, of the atlas, and `strip`, of one strip, in texels; `strips`, in the order above: `name`, `x` and `y` of its top left texel in the atlas, `scale`), `door` (`w`, `h` in units and the pixel rectangles of its two `frames`), `frame` (`hw`, `hh`, `moulding`, `rx`, `ry`), `texelsPerUnit` of each image, and `sprites`: the size in units of every frame of the atlas |

### resolution

"Séance Photographs", the art of the demo `stage-masks-resolution`, from
`stage-masks/resolution/seance.mjs` with `layout.mjs` (where the frames hang and the shape of the
arched window, shared by both generators and written into `layout.json`), `photograph.mjs` (the two
plates) and `wall.mjs` (the wall and the frames). Units of the stage throughout: origin in the
middle, y up, 2 texels per unit; every image is loaded with the default `flipY`. The photograph is
one SVG scene in grey values, drawn in two depths so that the spirit can stand between them, and
finished per pixel; no font is used. The fog that shows the spirit plate is no asset: the demo works
it out per pixel at run time.

| file | size | what |
| --- | --- | --- |
| `wall.webp` | 2400 × 1280, opaque | the whole view, x ±600, y ±320 units: the back parlour of a spirit photographer — a flocked paper of lozenges in a bruised violet gone almost black, damp in places; a picture rail at y = 292; three ebonised frames hung on cords from hooks on the rail, the photographs' middles at x = −385, 0, 385 and y = 34, each a moulding 22 units wide with an incised gilt line, a beaded gilt slip and a cream mat 18 units wide around an arched window (280 × 380 units, its top a segmental arch rising 46 units over the corners) that is left dark for the photograph; a brass plaque 236 × 34 units with two screws 262 units below each photograph's middle, left blank for the demo's words; a dado rail at y = −276 and the panels of a dark wainscot below it. Lit by a soft pool above each frame, falling off to the corners |
| `living.webp` | 560 × 760, straight alpha | the living plate, 280 × 380 units: a widow in mourning black (a widow's cap, a lace collar with a jet brooch, a bell of black silk, her hands folded over a handkerchief) in a tall carved chair with buttoned upholstery, a table with a fringed cloth, a vase of lilies and a small portrait of a man at the left, a painted backdrop of a fluted column, a balustrade and a velvet drape, a floral carpet. Lit from a skylight at the upper left, toned in warm albumen sepia, a lens vignette, grain, foxing and silvering at the rim. The arched window is the alpha, anti-aliased |
| `spirit.webp` | 560 × 760, straight alpha | the spirit plate, the same studio and the same pose: the studio sunk into a cold blue-black, a veiled figure standing behind the chair (its head at (−10, 134) from the middle of the plate, hollows under the veil where the eyes and the mouth are, the veil falling behind the chair and thinning out), its long pale hands on her shoulders, ectoplasm falling from her lips into her lap, a glow around all of it and a mist hanging in the plate, the highlights the green of ectoplasm. Same alpha as the living plate |
| `layout.json` | | `texelsPerUnit`, `wall` (the frame of `wall.webp`), `photo` (`w`, `h`, `arch`), `panels` (the middle of each photograph), `mat`, `frame` (their widths) and `plaque` (`dy` below the photograph's middle, `w`, `h`), in units |

## camera-rig-two-rooms

"The Night Shift", the asset of the demo `camera-rig-two-rooms`, from
`camera-rig-two-rooms/generate.mjs` and `blender_observatory.py`. Not drawn but **built and baked**:
Blender builds two rooms of an abandoned observatory from primitives and procedural materials,
lights them, and Cycles bakes their light — direct and indirect diffuse light and emission, no
glossy light, since that depends on the view — into one texture over one UV atlas of the whole
scene; OpenImageDenoise cleans the bake, guided by a baked albedo, and AgX (Medium High Contrast)
tone-maps it to 8 bits. Every mesh is joined into one, with one material whose texture goes straight
into the output: the exporter writes it as `KHR_materials_unlit`, so the picture is the same under
WebGPU and WebGL 2 and the scene needs no light in three.js. Cycles bakes on a GPU when it finds one
and on the CPU otherwise, with a fixed seed; as with `matte-3d`, a GPU bake is not the same byte for
byte on every run, and two runs differ by up to 8 levels in a few texels of the baked texture (a
mean of 0.03 of 255). The `.glb` lands in `camera-rig-two-rooms/.render-cache/` (ignored by git)
beside the baked PNG, and `--skip-render` reuses it. The generator checks the cameras, the clip and
the unlit material before it copies the file.

| file | size | what |
| --- | --- | --- |
| `two-rooms.glb` | about 1.2 MB | one mesh `observatory` (about 32 000 vertices, positions and one UV set, no normals), one unlit material with a 4096 × 4096 WebP (`EXT_texture_webp`, required), three perspective cameras, one animation |

Units are metres, y up (Blender's z up, turned by the exporter); north is −z, east +x. **The control
room** spans x from −5 to 0 and z from −2.1 to 2.1, 2.7 high: green institutional paint below a dark
band, a sick cream above it, faded mint and cream linoleum, acoustic ceiling tiles; a long desk
under the north wall with two beige terminals glowing green, a keyboard, papers, a mug and a desk
lamp in a pool of amber; a swivel chair pushed back and turned away; a filing cabinet with a drawer
open and a dead plant on it; a star chart and a clock stopped at 3:17 on the west wall; a radiator
under a window whose venetian blinds cut the moonlight into stripes across the floor; one
fluorescent tube still burning dim and cold, the other dead but for a glow at one end. **The door**,
1 × 2.1 m in the east wall at z = 0, has a steel frame through both walls, a steel leaf with a
porthole swung wide into the control room, and a plate above it, "DOME · KEEP DARK". **The dome** is
a drum of radius 3.6 m and 2.3 m high under a half sphere, its axis at x = 4: painted steel panels
gone to rust, wooden floorboards, a rail and ribs; a slit open to the south over the zenith, the
moonlight falling through it onto the floor and the pier; a refractor on a fork mount on a concrete
pier, aimed out of the slit; a red safelight in a wire cage beside the door; a stepladder at the
eyepiece, a stool, a table with the open logbook and a red torch, a rolled chart and a cable on the
floor. Outside is nothing: the clear colour of the stage shows through the window and the slit.

**Cameras** — all three perspective, 16:9 (`aspectRatio` 1.778), `znear` 0.05, `zfar` 40, found by
the name of their node (`gltf.scene.getObjectByName()`):

| node | yfov | where |
| --- | --- | --- |
| `camera_control_room` | 58.7° | in the south-west corner of the control room at eye height, looking north-east over the chair to the desk and the open door, the dome red beyond it |
| `camera_dome` | 64.7° | in the south-east of the dome, looking north-west past the telescope to the moonlit floor, the safelight and the door back to the control room |
| `camera_flight` | 49.4° | animated by the clip below; at rest it stands where the clip starts |

**Clip** — `through_the_door`, 7 s (168 frames at 24 fps, sampled per frame), translation and
rotation of `camera_flight` alone: from beside `camera_control_room` past the desk, through the door
at x = 0 at about 4 s, round the north side of the pier while it looks up along the moonlight to
the slit, and out to beside `camera_dome`, looking as it does. The demo plays it paused and scrubs
it through a key of a `CameraRig` track.

## camera-rig-into-the-map

"Station 4", the assets of the demo `camera-rig-into-the-map`, from
`camera-rig-into-the-map/generate.mjs` and `blender_survey.py`: a sheet of a field survey of a dry
basin and the place it marks, both **built in Blender** in one run. The map is flat ink on paper,
rendered top down with Cycles through an orthographic camera (64 samples, the view transform
*Standard*, so the colours land as written): a ground mesh carries the hill shade and the tints as a
colour attribute that multiplies an aged paper, and contours (marching squares over a height field
of value noise), hatching, symbols and text are meshes and text objects of their own above it, in
Blender's bundled DejaVu Sans Mono and Inter. sharp turns the PNG into a WebP (quality 88). The
diorama is built, lit and baked as `camera-rig-two-rooms` is — one mesh, one unlit material, the
light of Cycles baked into one 4096 × 4096 texture, denoised and tone-mapped by AgX (Medium High
Contrast) —, and so it shares its exception: a GPU bake is not the same byte for byte on every run.
Neither is the GPU render of the map, by a level of 1 in a handful of pixels.
The render cache is `camera-rig-into-the-map/.render-cache/` (ignored by git), and `--skip-render`
reuses it. The generator checks the camera, the node of the lamp, the unlit material, the size of
the sheet and of its picture before it writes the files.

| file | size | what |
| --- | --- | --- |
| `survey-map.webp` | 3200 × 1800, opaque | the sheet, two pixels per map unit |
| `survey-map.json` | | `width`, `height` (1600, 900: the sheet in map units), `station` (`x`, `y` of station 4 on the sheet, and `unitsPerMetre`, 6: how many map units a metre of the diorama takes there), `route` (412 points `[x, y]` 8 units apart, a closed loop) |
| `station.glb` | about 1.1 MB | one mesh `station` (about 25 000 vertices, positions and one UV set, no normals), one unlit material with a 4096 × 4096 WebP (`EXT_texture_webp`, required), one perspective camera, one empty, no animation |

**The map** is in map units, x to the right and y up, its origin in the middle of the sheet; one
unit is 10 m of the basin, so the grid of 100 units is a kilometre. *Basin survey · sheet 7*, 1974:
contours every 10 m in sepia, every fifth heavier; a dry salt lake in the west (hatched, its shore
dashed in blue), the dry bed of Shale Creek running into it, Long Ridge across the middle, scrub as
little green circles, three trig stations, a track from the south edge to station 4, the grid with
its numbers, a title block with a scale bar and a north arrow, a coffee ring, the folds of the
sheet. The dashed red route of the field party is `route` in the JSON, with its four camps.
**Station 4** lies at `station`, in the middle of *the Hollow*: inside 150 units of it the height is
a function of the distance alone, so the contours there are circles drawn with a compass. The symbol
of the station is the diorama seen from above at `unitsPerMetre` — the hut, the black disc of the
hole, the ring of stakes — and the red pencil of the last survey rings it: "ST.4 — last contact
03:12", "contours close", "no echo from the hole", "compass drifts 40° here". The ring of small
crosses around the Hollow is dead trees.

**The diorama** is in metres, y up (Blender's z up, turned by the exporter), north −z and east +x,
its origin the middle of the hole at ground level, so that it lies on the symbol on the sheet when
the marker of the map is turned by +90° about x and scaled by `unitsPerMetre`. A plug of the basin
10 × 10 m, cut 2.6 m deep with its strata showing — topsoil, ochre clay, a pale band of ash, grey
shale —, its top sinking toward a perfectly round hole of radius 1.45 m that goes black within a
metre and gives off a faint cold light far below. Round the hole bare, bleached ground and a ring
of fourteen survey stakes at 2.5 m with orange tape, one span torn; a theodolite on its tripod aimed
at the hole; an empty folding chair facing it; a sign "STATION 4 · KEEP CLEAR". North-west of it a
prefab hut of corrugated metal (3 × 2 m, its middle at x = −2.9, z = −2.5), its window lit, its door
ajar onto a pool of light; a generator with its cables to the hut, to a floodlight on a pole that
lights the hole cold white, and one over the rim into the hole; oil drums, a crate, rocks, five dead
trees, and in the west a lattice mast with a red lamp on top. Outside is nothing: the clear colour
of the stage shows round the plug.

| node | what |
| --- | --- |
| `camera_station` | perspective, 16:9 (`aspectRatio` 1.778), `yfov` 42.6°, `znear` 0.05, `zfar` 80; 21 m from the origin in the south-east, looking down onto the plug, all of it in the frame with the mast |
| `mast_lamp` | an empty in the red lamp on top of the mast, at (−4.1, 6.58, 0.7), for a glow of the demo's own |

## stage-art-machine

"The listening machine", the art of the demo `stage-art-machine`, from `stage-art-machine/generate.mjs`
and `blender_machine.py`: a brass contraption on a foggy pier that listens to the fog through two
horns, **rendered in Blender part by part** and packed as the layers of one painting. Blender builds
the machine and the pier from primitives and procedural materials and renders each part alone with
Cycles through one orthographic camera — from the front and 10° from above, 1280 × 800 pixels, one
pixel 5 mm on the plane of the camera —, on a transparent film (the fog opaque), AgX (Medium High
Contrast), denoised by OpenImageDenoise. The renders are the full canvas each, transparent around
their part, so the place of a part on the canvas is the place it was rendered at. The generator
cuts the faint pixels by a soft knee — every alpha lowered by 8 and stretched back to 255, so that
a part that fades out shows no step —, trims each part to its pixels and rounds the trim out to a
grid of 8 pixels, then packs the parts into one atlas (`lib/pack.mjs`, 4 pixels apart) in the
layout of free-tex-packer's "JSON (hash)" exporter (`lib/formats.mjs`): `sourceSize` the canvas,
`spriteSourceSize` the trim — §4.3 of the proposal *stage-art-layers*, read by `StageArt` as a
trimmed atlas. Cycles renders on a GPU when it finds one and on the CPU otherwise (`--cpu` in the
arguments of `blender_machine.py` forces it), with a fixed seed. As with `matte-3d`, a GPU render is
not the same byte for byte on every run: two runs differ by a mean of 0.14 of 255 in the atlas. The
grid of the trims makes it unlikely that this noise moves a box — two runs gave the same
`machine.json` —, but it cannot rule it out: a `machine.json` that changes after a render of an
unchanged scene is worth a look at the boxes before it is committed. The renders land in
`stage-art-machine/.render-cache/` (ignored by git) with a `layout.json` of the canvas and the
pivots, and `--skip-render` reuses them. To take the GPU out of it — at many times the cost, and
not checked here for whether two such runs agree byte for byte —, render into the cache with
`blender -b --factory-startup --python blender_machine.py -- .render-cache --cpu` in
`stage-art-machine/`, then pack it with `pnpm lookbook:assets --only=stage-art-machine --skip-render`.

| file | size | what |
| --- | --- | --- |
| `machine.webp` | 2048 × 2048 | the atlas: lossy colour (quality 90), lossless alpha, the colour of each part carried 4 pixels out into the clear pixels around it (`exact`), so that `linear` filtering darkens no edge |
| `machine.json` | | free-tex-packer "JSON (hash)", trimmed, the frames in packing order |

Load it with `["linear", "srgb"]`. The atlas keeps no stacking order; bottom first it is `fog`,
`strip`, `body`, `flywheel`, `needle`, `glass`, `lever`, `lamp`, `glow`, `steam` — the strip hangs
**behind** the cabinet, so that a strip moved up hides under it.

| frame | layer | what |
| --- | --- | --- |
| `fog` | `fog` | opaque, the whole canvas, untrimmed: wet planks of a pier running into fog, a bollard and a red channel lamp on the left, a cold pier lamp and a coil of rope on the right, the shadows of the legs of the machine on the planks |
| `body` | `body` | everything that does not move: a cabinet of dark green enamel worn to iron on its edges, brass trim and rivets, on four splayed iron legs; two brass horns turned to the fog on the left; the dial (bezel, cream face 0 … 16, "ECHO — fathoms of fog", a red band from 12), a small "HUMIDITY" gauge, three knobs, louvres, a plate "FOG LISTENING APPARATUS · No. 7"; the notched quadrant of the lever; the chimney; the arm the lamp stands on; the pedestal and the shaft of the flywheel; the shadow the cabinet throws onto the deck, semi-transparent |
| `strip` | `strip` | a punched paper strip, 56 × 184 with its trim, hanging from under the cabinet, its foot curling forward at y = 685, about 130 pixels below the bottom of the cabinet; 140 pixels up it is hidden behind it |
| `flywheel` | `flywheel` | a spoked iron flywheel, 298 pixels across, with brass rings and a red mark on the rim |
| `needle` | `needle` | the needle of the dial, blued steel with a red tip and a counterweight, pointing straight up (8 on the scale); a turn of ±120° covers the scale |
| `glass` | `glass` | the reflections of the domed glass over the dial alone, see-through |
| `lever` | `lever` | a steel lever with a bakelite grip and knob, pointing up and 18° to the left |
| `lamp`, `lamp-on` | `lamp` | a caged lamp on top of the cabinet, its glass dark (frame 0) and lit amber (frame 1) |
| `glow` | `glow` | the light of the lit lamp in the fog: rendered on black, light alone, then made a layer — the brightest channel the alpha, the colour lifted by it — and faded out between 130 and 320 pixels from the lamp |
| `steam#0` … `steam#11` | `steam` | a plume of steam rising from the chimney and drifting left, a loop of 12 frames: frame 12 would be frame 0 (two drifting noises crossfaded); the alpha blurred by the kernel 1 4 6 4 1, since the denoiser leaves the alpha of a volume grainy. The atlas carries no timing — the demo plays it at 12 frames a second |
| `flywheel.pivot`, `needle.pivot`, `lever.pivot` | — | pivot markers, a dot of 2 × 2 white pixels: the middle of each, a corner between pixels, is the pivot of its layer |

**Pivots**, in canvas pixels, y down: `flywheel` (985, 430) — its hub; `needle` (580, 420) — the
middle of the dial; `lever` (790, 470) — its hub on the quadrant. The strip has no marker: the
demo gives it the pivot (715, 545), the middle of its width where it leaves the cabinet. The middle
of the lamp is at (835, 178).

## stage-art-aseprite

"The night-shift machine", the art of the demo `stage-art-aseprite`, from
`stage-art-aseprite/generate.mjs`, `paint.mjs` and `vending-machine.lua`: a vending machine on a
street at night with odd goods behind its glass, a black cat beside it and a moth at its neon sign,
**pixel art in one Aseprite file**. `paint.mjs` paints every picture by code at its size — the
lights of the street worked out per pixel and dithered with a 4 × 4 Bayer matrix, the goods, the
cabinet and the visitors from shapes and short pixel art written as text, the sign in *Press
Start 2P* — as one full canvas of 480 × 300 per layer and frame. `vending-machine.lua` builds the
Aseprite file out of them through Aseprite's Lua API: the frames and their durations, the layers
bottom first in their groups, their user data, one cel per picture cut to its pixels, a tag per
loop and a slice with a pivot per moving part. The generator then exports the file as the guide
`packages/twopoint5d/docs/stage-art.md` tells a user to:

```sh
aseprite -b --split-layers --trim --ignore-empty vending-machine.aseprite \
  --sheet vending-machine.png --sheet-type packed --shape-padding 2 --merge-duplicates \
  --data vending-machine.json --format json-array \
  --filename-format '{layer}#{frame}' --list-layers --list-tags --list-slices
```

`--sheet-type packed`, `--shape-padding 2` and `--merge-duplicates` keep the sheet small and its
pictures two pixels apart; a picture that repeats in a loop — the tube on, the light at full — is
one picture in the sheet, which several frames name. The output is the same byte for byte on every
run with the same Aseprite: the file, the sheet and the json.

| file | size | what |
| --- | --- | --- |
| `vending-machine.aseprite` | | the Aseprite file, the layout: open it in Aseprite to see the layers, the groups, the slices and the tags |
| `vending-machine.png` | 1437 × 361 | the sheet: straight alpha, the pixel art opaque or clear, the glows, the light, the glass and the water see-through |
| `vending-machine.json` | | Aseprite's json-array, split by layers, trimmed, empty cels left out, every picture named `{layer}#{frame}`, with `meta.layers`, `meta.frameTags` and `meta.slices` |

Load it with `atlasAdapter: 'aseprite'` and `["nearest", "srgb"]`, at `maxPixelZoom` 2. The canvas
is 480 × 300; the clear colour of the night around it is `#070912`.

**Frames and tags.** Frame 0 is the rest of every layer. Each loop has frames of its own after it,
and a tag over them named like the layer it loops; `light` and `tube` are two tags over the same
frames, so the light on the street flickers with the tube. A layer has a cel at frame 0 and in the
frames of its tag; at every other frame its cel is empty.

| tag | frames | direction | durations (ms) | loops |
| --- | --- | --- | --- | --- |
| `sign` | 1–8 | `forward` | 2000, 70, 90, 420, 1600, 60, 110, 80 | the F of "SHIFT" stutters out twice, then the whole sign dims twice |
| `coil` | 9–16 | `forward` | 90 each | the coil of the cassette turns, its gap stepping 45° a frame |
| `tube`, `light` | 17–24 | `forward` | 2600, 60, 90, 50, 140, 1800, 70, 120 | the tube and its light: on, off, on, dim, off, on, dim, on |
| `display` | 25–28 | `forward` | 900, 500, 700, 1200 | `OPEN`, `ALL`, `NITE`, `0.50` |
| `moth` | 29–32 | `forward` | 50 each | wings up, out, down, out |
| `cat` | 33–38 | `pingpong` | 400, 140, 120, 120, 140, 300 | the tail swings out and back; the cat blinks at frame 38 |
| `goldfish` | 39–44 | `forward` | 180 each | the fish swims right, turns, swims left, a bubble rises |

**Layers**, bottom first; a depth comes from the user data `depth=<n>` of a layer or its group.

| layer | group | user data | pivot (canvas, y down) | what |
| --- | --- | --- | --- | --- |
| `wall` | `street` | `depth=40` (the group's) | — | brick lit cold by the window and pink by the sign, dissolving into the night where the light ends; a drainpipe, a torn poster of a lost cat |
| `pavement` | `street` | | — | slabs, the curb and the road, a puddle with the lights in it; the shadows of the machine, the bin and the cat |
| `light` | `street` | | — | the cold light of the window on the wall and on the pavement, see-through in steps of alpha; frames at full, half and a sixth of its strength |
| `cabinet` | `machine` | | (238, 256) — between its feet | the red cabinet: the sign box, the window with its lit compartments, shelves and price labels, the panel (display window, keypad, coin slot with its warm ring, bill slot, a moon sticker, the coin return), the bay, a grille, the plinth and the feet |
| `tube` | `machine` | | — | the fluorescent tube at the top of the window: on, dim, off |
| `canned-rain`, `spare-moon`, `lost-key`, `night-light` | `goods` | | (183, 100), (209, 100), (235, 100), (261, 100) | the top shelf, each pivot the middle of its foot on the shelf |
| `goldfish`, `cassette`, `sardines`, `rubber-duck` | `goods` | | (183, 146), (209, 146), (235, 146), (261, 146) | the middle shelf; the goldfish swims |
| `cactus`, `batteries`, `instant-noodles`, `lonely-sock` | `goods` | | (183, 192), (209, 192), (235, 192), (261, 192) | the bottom shelf |
| `coils` | `machine` | | — | the wire coils round the goods, seen end on, but the one of the cassette; their far loops only beside the goods |
| `coil` | `machine` | | (209, 136) | the coil of the cassette, which turns |
| `glass` | `machine` | | — | two thin streaks and a glint on the glass, see-through, so that a click between them lands on the goods |
| `display` | `machine` | | — | the red LED word of the display and its glow |
| `flap` | `machine` | | (222, 208) — on its hinge | the smoked flap of the bay, "PUSH" |
| `sign` | `machine` | | (234, 40) — where it stands on the cabinet | "NIGHT SHIFT" in pink neon between a crescent moon and a star, glowing; each letter on, dim or off |
| `bin` | — | | (128, 258) | a ribbed steel bin left of the machine, a crumpled can on its lid |
| `cat` | — | | (350, 268) — under its paws | a black cat, rim-lit by the window, yellow-green eyes |
| `moth` | — | `depth=-12` | (150, 30) | a moth at the sign |

Each pivot is the pivot of a slice named like its layer, a corner between pixels: the bottom left
corner of the pixel the slice's pivot marks.

## stage-art-depth

"The drowned platform", the art of the demo `stage-art-depth`, from `stage-art-depth/generate.mjs`,
`blender_platform.py` and `drowned-platform.lua`: an underground station at night whose track bed
has flooded — the mouth of a tunnel at the far end of the hall, cast-iron pillars down the platform,
someone waiting at its edge under a red umbrella, torn cables hanging in front —, **rendered in
Blender plane by plane and laid out as the planes of a multiplane camera in one Aseprite file**.
Blender builds the station from primitives and procedural materials and renders it through one
perspective camera that looks straight down the hall, level, with Cycles, 384 samples a layer (512
for the light of the train), AgX (Medium High Contrast), denoised by OpenImageDenoise. Its field of
view is the one of a `ParallaxProjection` whose camera stands 600 canvas pixels in front of its
plane, and that plane lies 8 m in front of the camera, through the figure: one metre there is 75
canvas pixels, and a thing `L` metres from the camera lies `(L − 8) · 75` canvas pixels behind it —
the depth of its plane. Each layer is rendered alone on a transparent film, the others invisible to
the camera but there for the light, the shadows and the reflections, so a far plane is whole behind
the near ones: a camera that moves sees what they hid. Where one thing runs through two planes the
near one fades out over the far one — the near part of the platform over its last 3 m —, and the end
wall is lit beyond the hall as well, so that a moved camera finds no hole and no unlit wall at the
edge of a plane.

The generator turns the renders into pictures of layers — the light of the train, rendered on black,
becomes a layer of light (the brightest channel the alpha, the colour lifted by it); every alpha
below 4 is cut with a soft knee; within 40 pixels of the edge of the canvas each colour sinks
towards the night `#040607`, by the same share in every layer, so the stack does too; the colour of
each layer is carried 2 pixels out into its clear pixels — and `drowned-platform.lua` builds the
Aseprite file out of them through Aseprite's Lua API: the frames and their durations, a group per
plane with its depth in its user data, the layers bottom first in their groups, one cel per picture
cut to its pixels, the tag of the ripples and the pivot slice of the light of the train. The
generator then exports the file as the guide `packages/twopoint5d/docs/stage-art.md` tells a user
to, with `--extrude` added for the linear filtering of a painted sheet:

```sh
aseprite -b --split-layers --trim --ignore-empty drowned-platform.aseprite \
  --sheet drowned-platform.png --sheet-type packed --shape-padding 2 --extrude --merge-duplicates \
  --data drowned-platform.json --format json-array \
  --filename-format '{layer}#{frame}' --list-layers --list-tags --list-slices
```

Aseprite keeps the colour of a clear pixel inside a cel, and `--extrude` repeats the edge of each
picture into its padding: sampled with `linear` filtering, no edge of a layer darkens. Cycles renders
on a GPU when it finds one and on the CPU otherwise (`--cpu` in the arguments of
`blender_platform.py` forces it), with a fixed seed. Two GPU runs give the same
`drowned-platform.json` and sheets that differ by a mean of 0.02 of 255 (1.9 % of the bytes); the
trims are found pixel by pixel, so a `drowned-platform.json` that changes after a render of an
unchanged scene is worth a look at the boxes before it is committed. The renders land in
`stage-art-depth/.render-cache/` (ignored by git) with a `layout.json` of the canvas, the depths of
the planes and the canvas pixel of the train's lamps, and `--skip-render` reuses them: from the same
cache the file, the sheet and the json come out the same byte for byte. `--composite` in the
arguments of `blender_platform.py` also renders the whole scene in one picture, `composite.png`, for
a look at the composition; the build does not use it.

| file | size | what |
| --- | --- | --- |
| `drowned-platform.aseprite` | | the Aseprite file, the layout: open it in Aseprite to see the planes, their depths, the tag and the slice |
| `drowned-platform.png` | 2868 × 772 | the sheet: straight alpha, the colour carried into the clear pixels round each picture |
| `drowned-platform.json` | | Aseprite's json-array, split by layers, trimmed, empty cels left out, every picture named `{layer}#{frame}`, with `meta.layers`, `meta.frameTags` and `meta.slices` |

Load it with `atlasAdapter: 'aseprite'` and `["linear", "srgb"]`, at `maxPixelZoom` 2. The canvas is
960 × 540: the view of the demo is the middle 768 × 432 of it, the rest painted round it for wide
windows and for the moves of the camera. The night round the canvas is `#040607`.

**Frames and tags.** Frame 0, 100 ms, is the rest of every layer. Frames 1–8, 110 ms each, are the
loop of the ripples under the tag `ripples` (`forward`); only the layer `ripples` has cels there, and
its frame 0 is the picture of frame 1.

**Planes**, back to front: each group is one plane, its depth in artwork pixels in its user data,
taken by the layers in it.

| group | user data | layer | box (x, y, w × h) | what |
| --- | --- | --- | --- | --- |
| `tunnel` | `depth=3900` | `bore` | 359, 194, 159 × 136 | the brick bore beyond the mouth over black water, its far end lost in the dark, two cold work lamps; a collar of brick round the mouth, behind the end wall, that fills the edge of the mouth when the bore drifts against it |
| | | `train-light` | 436, 256, 47 × 37 | the two lamps of a train far down the bore in a halo of haze, light alone; pivot (460, 278), between the lamps, from the slice `train-light` |
| `mouth` | `depth=1200` | `end-wall` | the canvas, opaque but for the mouth | the tiled wall at the end of the hall, wider and higher than the hall: the mouth of the tunnel under a concrete arch, a red signal, a caged cold lamp over it |
| `hall` | `depth=540` | `vault` | the canvas, clear where the end wall shows | the walls of white tiles with a green band and the tide marks of the flood, the ceiling and its iron beams, the far part of the platform from 8.6 m on, a bench, "WEIR LANE" on both walls, cold tubes on the left wall and the lamps over the far platform |
| | | `pillars` | 565, 159, 92 × 160 | three cast-iron columns down the far platform |
| `flood` | `depth=240` | `water` | 0, 314, 736 × 226 | the black water over the track bed, the station mirrored in it, a plank and a sheet of paper on it |
| | | `ripples` | 296, 365, 246 × 87 | a patch of the water with rings spreading from two drips, its alpha falling to 0 at its rim where the rings have died out, so it lies on `water` without a seam |
| `edge` | `depth=0` | `platform` | 530, 0, 430 × 540 | the near part of the platform — coping, yellow line, wet concrete — fading out from 9 m to 12 m over the far part, two columns, a lit lamp and a dead one |
| | | `figure` | 578, 185, 91 × 167 | someone in a long coat under a red umbrella the lamp glows through, a suitcase at their feet, turned towards the tunnel |
| `foreground` | `depth=-180` | `cables` | 0, 0, 960 × 192 | torn cables sagging across the top of the picture, a loose end with its copper showing, a dead pendant lamp |

The pivot of the slice is a corner between pixels: the bottom left corner of the pixel the slice's
pivot marks.

## stage-art-layer-files

"The specimen shelf", the art of the demo `stage-art-layer-files`, from
`stage-art-layer-files/generate.mjs` and `blender_shelf.py`: a shelf of specimen jars in the cabinet
of a research vessel — red coral, an octopus, a sea urchin, a nautilus and a starfish in yellowed
spirit, a brass fiddle rail in front of them, a drawer under the shelf with a paper tag hanging from
a hook, a chart pinned to the teak bulkhead behind —, **rendered in Blender layer by layer as
full-canvas PNGs**, the export a paint tool's "Export Layers" writes (§4.2 of the proposal
*stage-art-layers*). There is no atlas: the art trims each file to its pixels and packs the files
itself as it loads them.

Blender builds the cabinet from primitives, lathed jars, metaballs, curves and procedural materials
and renders it through one orthographic camera — from the front and 6° from above, 1280 × 800
pixels, one pixel 0.8 mm on the plane of the camera — with Cycles, 256 samples a layer (384 for the
jars), AgX (Medium High Contrast), denoised by OpenImageDenoise. Each layer is rendered alone on a
transparent film, the others invisible to the camera but there for the light, the shadows and the
reflections: a jar refracts the bulkhead and the shelf behind it and is opaque where its glass is, so
it lies on them as painted, and the film around it stays clear. The glass and the spirit cast no
shadows — Cycles traces no caustics here, and the specimens would stand in the dark. The light of the
porthole is rendered on black onto a plain matte screen where the bulkhead stands, light alone, so
that the layer can slide across the grain and the chart as the ship rolls.

The generator cuts every alpha below 6 with a soft knee — every alpha lowered by 6 and stretched back
to 255 — and every pixel of a jar outside a generous box round it that Blender writes, so that no
speck of render noise stretches the box the art finds; turns the light of the porthole into a layer
(the brightest channel times 0.6 the alpha, the colour lifted by it, faded out between 120 and 205
pixels from its middle); writes a pivot marker for each jar and for the tag; and paints the dust in
the light, seeded, the same on every run. Cycles renders on a GPU when it finds one and on the CPU
otherwise (`--cpu` in the arguments of `blender_shelf.py` forces it), with a fixed seed. Two GPU runs gave the same pictures but for 280 of 98 million channel values,
none off by more than 2 of 255, and the same boxes; the boxes are found pixel by pixel, so a file
whose box moves after a render of an unchanged scene is worth a look before it is committed. The
renders land in `stage-art-layer-files/.render-cache/` (ignored by git) with a `layout.json` of the
canvas, the depth of the bulkhead, the pivots, the boxes the generator cuts the jars to and the
middle of the light, and `--skip-render` reuses them: from the same cache every file comes out the
same byte for byte. `--only=composite` in the arguments of `blender_shelf.py` renders the whole scene
in one picture, `composite.png`, for a look at the composition; the build does not use it.

Every file is a PNG of 1280 × 800, straight alpha, the colour of a clear pixel 0. The demo hands them
to `new StageArt({files, baseUrl})` as a list in the order of this table, bottom first; the canvas
round the shelf is `#0d0705`.

| file | layer | what |
| --- | --- | --- |
| `wall@240.png` | `wall`, depth 240 | opaque, the whole canvas: the bulkhead behind the shelf, teak planks laid across with brass screws, a chart pinned to it ("R.V. PETREL", a sounding profile of station 147), lit warm from the right and cool from the porthole on the left |
| `sunlight.png` | `sunlight` | the light of the porthole on the bulkhead, light alone: a soft warm disc round (424, 167), see-through |
| `motes.png`, `motes-1.png` … `motes-7.png` | `motes`, 8 frames | dust in the light of the porthole, specks that drift on small circles and glint, a loop: frame 8 would be frame 0. Further frames of a layer by the `-<suffix>` of their names rather than a numbered `motes#n` strip: a `#` is sent as `%23`, and the lookbook's dev server finds no file under a name with a percent escape in it |
| `shelf.png` | `shelf` | the shelf board with its rounded front edge and the drawer under it — two brass cup handles, a card holder "No. 147 - 152" —, the shadows of the jars and the rail on the board |
| `coral.png`, `coral.pivot.png` | `coral` | a slender corked jar, a branch of red coral on a stone in pale spirit; pivot (230, 638) |
| `octopus.png`, `octopus.pivot.png` | `octopus` | a wide jar of green glass under a lid sealed with red wax and string, an octopus in yellowed spirit, its arms tangled at the bottom; pivot (455, 646) |
| `urchin.png`, `urchin.pivot.png` | `urchin` | a squat jar under a brass screw cap, a violet sea urchin on its spines; pivot (680, 649) |
| `nautilus.png`, `nautilus.pivot.png` | `nautilus` | a jar with a ground-glass stopper, a nautilus shell with brown flames hanging from a thread; pivot (895, 644) |
| `starfish.png`, `starfish.pivot.png` | `starfish` | a jar of green glass under a black bakelite cap, an orange starfish; pivot (1085, 648) |
| `rail.png` | `rail` | the brass fiddle rail across the front of the shelf on six turned posts, in front of the jars |
| `tag.png`, `tag.pivot.png` | `tag` | a paper tag on a string from a brass hook under the front edge of the shelf, "Sta. 147 · 2,600 fm · 14 March"; pivot (860, 705), the knot on the hook. It ends 12 pixels or more above the bottom of the canvas, so that it swings clear of the edge |

Each jar carries a paper label bent round its glass, its name in Latin and its station. A pivot
marker is a full canvas, clear but for a dot of 2 × 2 white pixels: the middle of the dot, a corner
between pixels, is the pivot of its layer — for a jar the middle of the front of its foot on the
shelf, the point it rocks about. `wall`, `sunlight`, `motes`, `shelf` and `rail` have no marker and
turn about the middle of their boxes.

## particles

"A cold night", the art of the demo `particles`, from `particles/generate.mjs` and
`blender_yard.py`: a yard in winter at night — a plank hut with a lit door and a window, a figure in
a long coat and a hat in front of the wall, a drainpipe down the corner of the hut with an elbow out
over an iced puddle, a generator of olive enamel with a red pilot lamp and an exhaust, a crate and
a shovel in the snow, a fence and a row of conifers, stars and a low moon. Blender builds it from
primitives and procedural materials and renders it once with Cycles through one perspective camera,
1280 × 800 pixels, AgX (Medium High Contrast), denoised by OpenImageDenoise, with a fixed seed, on a
GPU when Cycles finds one and on the CPU otherwise (`--cpu` forces it). As with the other renders on
a GPU, two runs give the same picture, not the same bytes. The render lands in
`particles/.render-cache/` (ignored by git) with `points.json`, and `--skip-render` reuses it. The
frames of the particles are painted by the generator — soft falloffs and value noise —, untrimmed, and
packed 2 pixels apart (`lib/pack.mjs`) in TexturePacker's "JSON (Hash)" layout.

| file | size | what |
| --- | --- | --- |
| `yard.webp` | 1280 × 800 | the backdrop, opaque, quality 90 |
| `yard.json` | | `canvas` (`[1280, 800]`) and, in canvas pixels from the top left, the places the particles start from: `mouth` (of the figure), `pipeMouth` (the end of the elbow), `puddle` (its middle, on the ice) and `exhaust` (the top of the exhaust of the generator) — worked out by Blender from the points of the scene, so they move with it |
| `particles.png` | 128 × 128 | the frames below, straight alpha |
| `particles.json` | | TexturePacker "JSON (Hash)", untrimmed |

Load the backdrop with `["flipy", "linear", "srgb"]` — it is drawn on a plane of three — and the
particles with `["linear", "srgb"]`.

| frame | size | what |
| --- | --- | --- |
| `puff` | 64 × 64 | a puff of breath: a round falloff broken up by value noise, pale blue-white, made for a `tint` |
| `drop` | 12 × 28 | a drop of water: pointed above, round below, a lighter rim on its left |
| `droplet` | 10 × 10 | a small soft bead of water |
| `spark` | 24 × 24 | a white-hot core in an orange glow, made for an additive blend |
| `flake` | 24 × 24 | a snowflake of six arms in a faint glow |

## pick-targets

"The specimen room after hours", the art of the demo `pick-targets`, from `pick-targets/generate.mjs`
and `blender_room.py`: the back room of a natural history collection at night — shelves of specimen
jars in formalin and brine along a green plaster wall, a large jar with a pale octopus and a label,
a slim vial of blue liquid, a paper tag on a string, a bird skull on the top shelf, a beetle pinned in
a glass frame, a desk with an open ledger, a green glass lamp, a brass key and a magnifying glass, a
high window in moonlight, and a tall walnut cabinet with a glass door in the foreground on the left,
which hides the skull. Blender builds it from primitives and procedural materials and renders it with
Cycles through one perspective camera, 1280 × 800 pixels, AgX (Medium High Contrast), denoised by
OpenImageDenoise, with a fixed seed, on a GPU when Cycles finds one and on the CPU otherwise (`--cpu`
forces it) — twice: the room without the cabinet, and the cabinet alone over transparency, lit in the
room while everything else holds out. A moth is rendered from above in a scene of its own, twice. As
with the other renders on a GPU, two runs give the same picture, not the same bytes. The renders land
in `pick-targets/.render-cache/` (ignored by git) with `points.json`, and `--skip-render` reuses them.

| file | size | what |
| --- | --- | --- |
| `room.webp` | 1280 × 800 | the room without the cabinet, opaque, quality 90 |
| `cabinet.webp` | 1280 × 800 | the cabinet alone, straight alpha, quality 92, lossless alpha |
| `room.json` | | `canvas` (`[1280, 800]`) and, for each of `jar`, `skull`, `vial`, `tag`, `beetle`, `frame`, `lamp`, `key`, `lens` and `cabinet`, in canvas pixels from the top left, `anchor` — the middle of its bounding box — and `box`, `[left, top, right, bottom]` of its bounding box on the canvas — worked out by Blender from the objects of the scene, so they move with it |
| `moth.png` | | the frames below, straight alpha, packed 2 pixels apart (`lib/pack.mjs`) |
| `moth.json` | | TexturePacker "JSON (Hash)", untrimmed |

Load `room` and `cabinet` with `["flipy", "linear", "srgb"]` — they are drawn on planes of three —
and the moth with `["linear", "srgb"]`.

| frame | size | what |
| --- | --- | --- |
| `moth-0` | 48 × 48 | a dusty brown moth from above, its wings out, rendered at 96 and scaled down |
| `moth-1` | 48 × 48 | the same moth, its wings raised in a beat |

## emissive-maze

"The glowing maze", the art of the demo `emissive-maze`, from `emissive-maze/generate.mjs`,
`blender_figures.py` and `blender_walls.py`: two figures that walk a maze of steel walls — the
**runner**, a courier android in a graphite suit with off-white shoulder plates and helmet crown, a
cyan visor and cyan light stripes on its forearms, shins, chest and back pack; the **crawler**, a
six-legged maintenance bot with a domed steel shell, four red eyes, a cyan stripe down its back
between two amber ones and a cyan ring on each leg —, one module of the walls, the floor and a spark.

Blender builds the figures from primitives and renders each frame of their walk with Cycles,
orthographic, 512 × 512 pixels, from eight directions an eighth of a turn apart, **twice**, with the
same geometry, camera, pixel filter and seed:

- **the colour**: lit by a warm key from the front left, a cyan rim from the back left and a magenta
  rim from the back right, AgX (Medium High Contrast), denoised by OpenImageDenoise, transparent film;
  the glowing parts show as lit panels in their colour;
- **the glow**: no light; each glowing material emits its colour at strength 1 under the Standard
  view transform, every other material emits black, on a black ground. What lies in front of a
  glowing part — an arm before the chest stripe — hides it.

The generator trims every colour frame to its opaque box and cuts the glow frame to the same box, so
both pack to the same place: `figures.webp` and `figures-glow.webp` are laid out frame for frame alike,
as `EmissiveMap` needs, and the generator checks it. The walls are rendered as textures in a scene
of their own. On a GPU two runs give the same picture, not the same bytes: in a test of the atlas of four views at
256 pixels, 113 823 of the 2 097 152 pixels of `figures.webp` differed, by at most 13 of 255 — the noise of the denoiser, spread
by the lossy encoding —; the glow, the walls and every other file came out byte for byte alike. The renders land in `emissive-maze/.render-cache/` (ignored by git), and
`--skip-render` reuses them. The floor and the spark are painted by the generator.

| file | size | what |
| --- | --- | --- |
| `figures.webp` | 4096 × 4096 | the colour atlas, the frames below, trimmed, straight alpha, packed 4 pixels apart (`lib/pack.mjs`) so that the mipmaps of one frame keep out of the next; quality 92, lossless alpha |
| `figures-glow.webp` | 4096 × 4096 | the emission atlas: the same frames in the same places, black where nothing glows, opaque within each frame, lossless so that its black stays black; nothing but its rgb is read |
| `figures.json` | | TexturePacker "JSON (Hash)", trimmed — the atlas of both sheets |
| `wall.webp` | 512 × 320 | the face of one wall module, 2 m wide and 1.25 m high, seen straight on: a slab of dark steel, two raised panels with bolts, a vent, the stencil `M-07` / `MAINT ACCESS`, a band of yellow and black hazard stripes at the foot, a trim along the top. Tiles left to right: the module ends in half a seam on either side. Opaque, quality 92. Nothing on it glows: stripes and stencil are paint |
| `cap.webp` | 512 × 128 | the top of the module, 2 m × 0.5 m from above, a groove down the middle and a notch at each end; tiles left to right; opaque, quality 92 |
| `floor.webp` | 512 × 512 | black glass for one cell of the maze, 2 m × 2 m: four tiles, a thin seam between them with a light edge, a haze of smudges; tiles both ways; opaque, quality 92 — the demo draws it translucent over the mirror image of the walls |
| `spark.png` | 64 × 64 | the frame below, straight alpha, 2 pixels from the edge |
| `spark.json` | | TexturePacker "JSON (Hash)", untrimmed |

Load the two figure atlases alike — `figures.json` through `atlasUrl` and `figures-glow.webp` through
`imageUrl`, both `["linear", "srgb"]` — so that they are read the same way up; the spark with
`["linear", "srgb"]`; the wall, the cap and the floor with `["linear", "srgb", "flipy"]` and
`"repeat"` where they repeat.

Every frame shows 2.4 m across, seen from 35° above; the ground point under the figure lies
in the middle of the width, 14 % of the height above the bottom (`anchorY` 0.86, counted from the
top). Drawn as an upright axis billboard, a frame stands 2.4 m wide and 2.4 / cos 35° ≈ 2.93 m high,
and shows the figure as the camera of the render saw it. The runner stands 1.85 m, the crawler about
0.8 m. Each frame is `<figure>_<view>_<frame>`:

| part | values |
| --- | --- |
| `<figure>` | `runner`, `crawler` |
| `<view>` | `front` (faces the camera), `back` (away from it), `left` (faces screen-left), `right` (faces screen-right), and between them `front-right`, `back-right`, `back-left`, `front-left` |
| `<frame>` | `0` – `7`, one cycle of the walk; the runner swings arms and legs, the crawler walks a tripod gait |

| frame | size | what |
| --- | --- | --- |
| `spark` | 32 × 32 | a white core in a soft white halo, made for an additive blend and a `tint`; the emission ramp of a def colours its glow |

## palm-grove

The palms of the demo `palm-grove` and the world around them, from `palm-grove/generate.mjs`,
`paint.mjs`, `blender_palms.py`, `paint-world.mjs` and `blender_dish.py`: three date palms, painted and
modelled by code, made to be drawn as meshes up close and as octahedral impostors (`bakeImpostor()`)
farther off, and the sand, the sky and the radio telescope dish they grow through.

`paint.mjs` paints every leaflet, date and scale of bark as a brush stroke with bristles of its own, at
twice the size, scaled down. `blender_palms.py` winds the trunks as a lattice of rhombs, the stumps of
old leaves, each a low pyramid, and sets the fronds in the spiral of the plant, each a strip along an
arched rib, folded into a shallow V. Nothing is rendered and nothing baked: the colour carries no sun and
no cast shadow, only what belongs to the plant, a dark heart, darker lower ranks and darker lower faces.
Both scripts are seeded, and the file comes out the same byte for byte on every run (compared over two
runs with Blender 5.3.1). The textures and the `.glb` land in `palm-grove/.render-cache/` (ignored by git),
and `--skip-render` reuses them. The generator checks the nodes, their feet and triangles, the materials
and the size of the file.

| file | size | what |
| --- | --- | --- |
| `palms.glb` | about 1.2 MB | three meshes, three materials, two WebP textures (`EXT_texture_webp`, required) |
| `dish.glb` | about 0.9 MB | the dish and the drift of sand against it, two materials, one WebP texture (`EXT_texture_webp`, required), three empties |
| `sand.webp` | about 0.4 MB | 1024 × 1024, tiling |
| `sky.webp` | about 0.8 MB | 4096 × 2048, equirectangular |

Units are metres, y up. The top-level nodes are found by their names
(`gltf.scene.getObjectByName()`), each unturned and unscaled, its foot at its own origin at y = 0 — all
three stand in the same place, so a page shows one at a time or moves them:

| node | triangles | width × height × depth | bounding radius | what |
| --- | --- | --- | --- | --- |
| `palm_tall` | 4864 | 7.0 × 11.1 × 7.0 | 5.7 | a slender trunk of 8 m, a round crown of 78 fronds, eight dry ones hanging, six bunches of dates |
| `palm_young` | 4384 | 4.8 × 2.8 × 4.8 | 2.7 | squat, a crown of 78 fronds almost from the ground, the lowest on the sand, two suckers |
| `palm_pair` | 4968 | 9.3 × 9.3 × 6.6 | 5.8 | two trunks of 6.9 m and 4.7 m leaning apart out of one root, crowns of 40 and 34 fronds, dates on the taller |

The bounding radius is that of `ImpostorSheet#radius`. Every primitive has normals, one UV set and a
vertex colour that multiplies the texture.

| material | `alphaMode` | sides | what |
| --- | --- | --- | --- |
| `fronds` | `MASK`, cutoff 0.4 | double | the hanging and the dry fronds, the suckers, the dates: one strip for both faces |
| `fronds_faced` | `MASK`, cutoff 0.4 | front | the upper fronds, which show a camera beside the palm their lower faces: two strips in the same place, wound against each other, the lower one darker and with normals of its own. Draw it single-sided, or the two fight for the depth |
| `bark` | opaque | front | the trunks |

The normals of a frond are those of its rib, turned partly towards the outside of the crown, so the
crown takes the light as one round body.

| texture | size | what |
| --- | --- | --- |
| `fronds` | 2048 × 2048 | rows of 512: a full green frond, one with gaps, a dry one, and in the last row a bunch of dates and the spear of unopened leaves, 1024 wide each. Stalk on the left, tip on the right. The clear pixels keep the colour of the leaves, so the mipmaps do not darken the edges |
| `bark` | 1024 × 512 | eight scales of 256 × 256: six old ones and, last in the second row, two young ones for the neck of the trunk |

**The world.** `paint-world.mjs` paints sand, sky and the paint of the dish with the brush of
`paint.mjs`, so that they belong to the same hand as the palms, and like them without sun or cast
shadow. Code paints them, not ComfyUI: the tiles close by construction (the brush and the noise wrap
around the picture), the dish's texture fits its cells exactly, and every byte comes again on every run.
`blender_dish.py` builds the dish. Dish, sand and sky stay below 3 MB together, which the generator
checks along with the rest below. Sand and sky are near-lossless WebP: the lossy coder treats the border
of a picture apart from its other side and opens a seam there that the painting does not have.

`dish.glb` — a radio telescope reflector 14 m across and 2.66 m deep, long out of use: a nearly closed
bowl of panels sitting edge to edge on 24 radial trusses tied by hoops, a few panels gone or hanging from
their upper edge, a hub behind the vertex, and the receiver cabin over the bowl on four slender legs from
the rim, one of them broken, its upper part hanging, the cabin sagged and askew. The cabin is an octagonal
drum of darker metal with a conical roof, a feed horn pointing down into the bowl, a hatch, a railing on top
and the stub of a ladder. Decades in the sand show in the paint and in the vertex colours: the rim is a band
of rust, the legs are rusted at their feet, the panels beside a gap and in the outer ring are rusted through
at their edges, a few whole panels are darker, cooler or yellowed, and everything up to 3.2 m above the sand
is dusted in its colour. Its axis stands 60° above
the horizon and looks towards +z turned 20° towards −x, so that a camera low in front looks into the bowl;
it has fallen 10° to the side, its low rim and the hub under the sand, its vertex 0.3 m above it,
everything below cut off at y = 0. Units are
metres, y up, the origin on the ground under the vertex. The generator checks the nodes, the cut at the
ground, its width, the triangles of both meshes together (at most 20 000) and the materials.

| node | triangles | what |
| --- | --- | --- |
| `dish` | 8092 | reflector, rim, trusses, hub, legs and cabin, 14.2 × 6.3 × 11.4 m (x × y × z). Material `dish`, opaque, one-sided: `dish.webp` times the vertex colour. A panel is a front and a back wound against each other, 3 cm apart; draw it one-sided |
| `drift` | 1808 | the sand blown against the dish along its cut, up to 0.42 m high, 2 m wide on each side. Material `sand`, a plain colour without texture: the page draws it in the sand of its ground, from the world position, so that it meets the plane without an edge |
| `palm_spot_1` … `_3` | — | empties on the ground (y = 0) where a palm grows through the dish: nothing of the dish stands within 0.42 m of the vertical line above them, which `blender_dish.py` checks. At (x, z): over `palm_spot_1` (1.96, −3.36) the reflector is 4.2 m up, over `palm_spot_2` (−1.08, −3.11) 3.4 m, over `palm_spot_3` (−2.80, −0.50), low in the bowl, 1.0 m. The clearing fits an upright trunk: `palm_tall` over the first two, `palm_young` over the third; the leaning trunks of `palm_pair` reach beyond it |

| texture | size | what |
| --- | --- | --- |
| `dish` | 1024 × 1024 | in the upper half eight panels of 256 × 256, pale grey-white metal, six from fresh to worn, one rusted through at its edges and one all over: thin seams, bolts, and few but wide runs of rust, dark umber where they start at a bolt or seam and orange-brown as they fray out downwards, never in blotches; `blender_dish.py` turns each panel's picture so that its down is down in the world. Then the bare back of a panel and the darker plates of the cabin, with the same runs; then a painted and a rusted strip of steel of 1024 × 128 for the beams, u along the beam |
| `sand.webp` | 1024 × 1024 | the bed of a dried-out lake, sand over a pale crust: ripples across v from one wind along v, each with a long slope, a pale crest and a short cool lee, two fields of them that take turns so that a crest forks and ends; brush strokes along the ripples, grains. Tiles without a seam on both axes; nothing in it stands out alone. Linear filtering, mipmaps and sRGB; made for about 8 m a tile |
| `sky.webp` | 4096 × 2048 | three.js's equirectangular layout. Dusty late light, warm and low around the middle column — towards +x for an untouched texture, turn the dome to put it where the sun is —, violet and blue away from it, veils of dust and the far dunes at the horizon, broad horizontal brushwork. No sun disc. The first row is the one colour of the zenith, the last that of the nadir, and the left and right edge meet |

## gale-wood

The painted forest of the demo `gale-wood` in the wind, from `gale-wood/generate.mjs`, `paint.mjs`,
`stamps.mjs`, `blender_trees.py`, `blender_folk.py` and `paint-world.mjs`: four strange tree species,
made to be drawn as meshes up close and as octahedral impostors (`bakeImpostor()`) farther off, the small
blue folk that peeks out from behind them, grass, flowers and lantern flowers as sprites, leaves and
blossoms for the particles, the forest floor and the evening sky.

Who holds the brush, by surface. **Blender** builds every shape from seeded `bpy` scripts: the trees, and
the folk as a model whose frames it renders, so the frames of an animation agree with each other.
**ComfyUI** painted the curated sources under `gale-wood/raw/`, each recorded in `raw/source.json` with
model, seed and prompt; no generator runs it. They are three sheets of single acrylic brush strokes on
white paper, the motifs of the plants and leaves cut free, the sky, and the concept of the folk, which no
generator reads. **Code** paints the surfaces that tile: `stamps.mjs` cuts the strokes out of their
sheets, and `paint.mjs` dabs them as the bark, the leaf cards of the crowns, the ground and the skin of the
folk, so the tiles close by construction. `paint-world.mjs` lays the sky around the horizon and cuts the
plants and the leaves free, and the generator packs the atlases. As in `palm-grove`, no texture carries
the sun: the golden light, the violet shade and the soft steps are the light function of the demo, so a
tree looks the same as a model and as an impostor. The one exception is the folk, see below.

The textures of the trees, the `.glb` and the frames of the folk land in `gale-wood/.render-cache/`
(ignored by git), and `--skip-render` reuses them when `trees.glb` and all 13 frames are there.
`trees.glb` comes out the same byte for byte on every run (compared over two runs with Blender 5.3.1, also with the occlusion below).
The folk is rendered with Eevee, which needs a GPU, and gives the same picture but not always the same
bytes, on one machine: in two of six runs one pixel of one frame was off by 1/255. Everything else comes
from code and repeats byte for byte over the same cache. The generator checks the nodes of the trees, their
feet, heights and triangles (2 000 to 6 000 each), that the bark of each tree stays in its strip, that
the foot of each trunk is darker than its bark at 1.8 to 2.5 m (the fir excepted: its boughs shade the
whole trunk alike), the materials and their `alphaMode`, the frames of the folk in the cache, the frame names of every atlas, that
no frame is blank, that each plant stands in the middle of its frame, that the ground tiles and the sky
closes, and that all outputs together stay within 6 MB (about 3.6 MB). It prints the measures of each
tree, from which the table below is written.

| file | size | what |
| --- | --- | --- |
| `trees.glb` | about 1.3 MB, at most 2.5 MB | four meshes, three materials, two WebP textures (`EXT_texture_webp`, required) |
| `folk.webp` | 1024 × 1024, about 0.2 MB | the frames of the folk, trimmed, straight alpha, packed 4 pixels apart (`lib/pack.mjs`) |
| `folk.json` | | TexturePacker "JSON (Hash)", trimmed |
| `plants.webp` | 2048 × 1024, about 0.6 MB | grass, flowers and lantern flowers, trimmed, packed 4 pixels apart |
| `plants.json` | | TexturePacker "JSON (Hash)", trimmed |
| `leaves.webp` | 512 × 512, about 0.07 MB | twelve leaves and blossoms for the particles, untrimmed, packed 4 pixels apart |
| `leaves.json` | | TexturePacker "JSON (Hash)", untrimmed |
| `ground.webp` | 1024 × 1024, about 0.6 MB | the forest floor, tiling, opaque, near-lossless |
| `sky.webp` | 4096 × 2048, about 0.9 MB | the evening sky, equirectangular, opaque, near-lossless |

The three atlases are WebP of quality 92 with lossless alpha. Unlike the pixel art of the other demos, the
clear and the half-clear pixels of a frame carry the colour of the nearest opaque pixel and not 0: the
cut-outs kept the white of the paper in their soft edges, which would show as a pale fringe, and the clear
pixels carry the colour of the motif into the mipmaps. Each stored rect reaches 2 pixels past its motif,
so the linear filter does not pull the clear black between frames into its edge. These are crisp painted
textures, not pixel art: linear filtering, mipmaps and sRGB throughout. The page loads the atlases through
`atlasUrl` with `["srgb", "mipmaps"]` and leaves three's trilinear filter as it is — the hint `"linear"`
would set the min filter to `LinearFilter` and with it turn the mipmaps off, and a wood seen from far off
would shimmer. It loads the ground with three's `TextureLoader` as it comes (flipped, mipmapped, trilinear),
sets sRGB, `RepeatWrapping` and an anisotropy of 16, and lays it 6 m to a tile in world x and z. The sky is
an sRGB texture sampled by `equirectUV()` at its top mip level.

**The trees.** Units are metres, y up. The top-level nodes are found by their names
(`gltf.scene.getObjectByName()`), each unturned and unscaled, its foot at its own origin at y = 0. All four
stand in the same place, so a page shows one at a time or moves them:

| node | triangles | width × height × depth | bounding radius | what |
| --- | --- | --- | --- | --- |
| `tree_corkscrew` | 3678 | 4.2 × 8.7 × 5.0 | 4.46 | a trunk that winds one and a half turns of a helix up to 5.4 m, then a slowly winding leader with six tilted, offset discs of leaves, orange and ochre in turn, each domed on top and darker beneath |
| `tree_lantern` | 4926 | 6.1 × 5.8 × 6.3 | 3.64 | a short bulbous trunk, six long branches that arch up and hang down, rose leaves hanging from them like curtains, and twelve spindle pods (0.74–0.86 m) under them like closed eyes |
| `tree_knot` | 2992 | 5.7 × 7.8 × 4.5 | 4.23 | a trunk that splits at about 1.2 m and joins again at about 4.1 m, leaving a hole to look through, and four offset round puffs of orange-red leaves on visible branches |
| `fir_spire` | 4676 | 5.6 × 11.7 × 5.4 | 6.21 | a fir of 84 boughs on a spiral, 14 to a turn, each turn from long to short like a spiral stair; each bough a fan of three twigs whose tips curl up |

The bounding radius is that of `ImpostorSheet#radius`: the farthest vertex from the centre of the box.
Every primitive has normals, one UV set and a vertex colour that multiplies the texture. The vertex
colours carry what belongs to the tree as a whole, darker hearts, undersides and lower boughs, the tint of
each disc, puff or bough, and no sun. The normals of the leaf cards lean out of the body they belong to (the
disc, the puff, the curtain, the cone of the fir), so a crown takes the light as one body. The vertex colours
also carry ambient occlusion, cast by 32 rays per vertex over the tree's own triangles and the ground
(`Tree.occlude()`, out to 3 m, `1 − 0.6 · hits / 32`): it darkens the inside of a crown and the foot of a
trunk and leaves the outside as it was. It is baked into the colour before the export, so a model and the
impostor sheets baked from it agree. Rays and not a Cycles bake, because they need no GPU and give the same
bytes on every machine.

| material | `alphaMode` | sides | what |
| --- | --- | --- | --- |
| `bark` | opaque | front | the trunks and branches |
| `leaves` | `MASK`, cutoff 0.4 | double | the leaf cards of every crown, and the needles of the fir |
| `pods` | opaque | front | the pods of `tree_lantern` alone; it samples the last card of the lantern row of `leaves` |

| texture | size | what |
| --- | --- | --- |
| `bark` | 1024 × 1024 | four strips 256 wide, one per species in the order `tree_corkscrew`, `tree_lantern`, `tree_knot`, `fir_spire`, each closed left to right and top to bottom. A trunk maps one turn onto the u range of its strip, inset by 1.5 pixels on each side, and is cut into rings whose v runs from 0 to 1, so the bark repeats up the trunk without leaving its strip. The sampler wraps (`REPEAT`, the exporter's default), but nothing relies on it: the u of a trunk never reaches the edge of its strip, and the generator checks it. A page must not rely on the wrap across strips either: tiling the bark further would run into the next species. At the smallest mip levels the strips bleed into each other a little, which the inset does not prevent |
| `leaves` | 2048 × 2048 | one row of four cards 512 × 512 per species, in the order of the bark strips; the last card of the lantern row is its pod, opaque, for `pods`. The clear pixels keep the colour of the leaves, so the mipmaps do not darken the edges |

**The folk.** A puppet 0.9 m tall, angular and spindly: a head like a long, narrow, sharp diamond, two
huge blank white eyes, a tiny body, stick-thin long arms and legs, a ragged cape of dark blue triangular
leaves. It copies no existing character. Blender renders it orthographic, straight from the front, at 256
× 384 pixels. A frame shows 1.1 m high and 0.733 m wide (349 pixels per metre). The ground point under the
figure lies 35 % of the width from the left and 4 % of the height above the bottom (`anchorY` 0.96,
counted from the top, pixel (89.6, 368.6)). These are the measures of the asset; the page draws the folk 1.6
times as large (`FOLK_SCALE` in `gale-wood.astro`, the `scale` option of its `Folk`), so that a peek reads
from a few metres: a frame of 1.76 × 1.17 m, a puppet of about 1.44 m, 218 pixels per metre, and the cover
line 0.27 m right of the ground point. The shares of the frame below hold at any scale.

The figure leans out to image +x, which is its own left as it faces the camera; a page that wants it to
peek out on the other side flips the sprite. The cover it hides behind is not rendered. Its edge is the
**cover line**, a vertical line at u = 0.5818 of the frame, 0.17 m right of the ground point: a page puts
the right edge of the trunk's silhouette there, in front of the folk. Frames `peek-00` to `peek-03` show
nothing to the right of it. From `peek-04` the head comes out and the leading hand takes hold of the edge.
In `peek-07` the head, both eyes, a shoulder and that hand are out.

The frames are packed trimmed to the box of the figure, 2 pixels wider all round. `spriteSourceSize` and
`sourceSize` keep where each box lay in its frame of 256 × 384, the same for every frame. A sprite sized by
`sourceSize` (the trim margins of `AtlasFrame`) keeps feet and cover line in place from frame to frame,
and the anchor and the cover line above are shares of that untrimmed frame.

The light of the folk is baked, the one texture of the demo that carries the sun, because a sprite cannot
be relit. Three soft steps from a sun at the front left, a violet shade, the cobalt and a warm light, times
the brush strokes of its painted skin, and a warm rim on the right and top of the silhouette. A page draws
the folk unlit, or with a light that leaves its colour alone.

| frames | what |
| --- | --- |
| `peek-00` … `peek-07` | leaning out from behind the cover: `peek-00` upright, arms at rest, wholly behind the cover line; then the whole upper body leans out from the hips, the head in line with the spine and cocked back a little, curious, from `peek-04`. Played forwards and back, it leans out and hides again. `peek-00` stands ready to creep out, a hand at its chest: as a rest pose in the open, `peek-07` or `blink-00` reads better |
| `blink-00` … `blink-03` | the pose of `peek-07`, its lids coming down over the eyes: open, half shut, shut, half shut. `blink-00` is `peek-07`, so peek, blink and peek back run on without a jump |
| `hide-00` | squatting low with the cape pulled shut round it, a bundle of leaves with only the head and the eyes over the collar |

**The plants.** Grass, flowers and lantern flowers that ComfyUI painted at 1024 × 1024, cut free with
BiRefNet, kept at half that size. Each frame is untrimmed in `sourceSize`, its foot in the middle of the
bottom edge: anchor the sprite at u 0.5 of its width, at the bottom. The foot is where the paint of the
lowest tenth of the plant lies, weighted by its alpha, and the frame reaches as far on both sides of it as
the plant does on its wider side. The packer trims the empty side again, so a frame that leans far to one
side is twice as wide in `sourceSize` as in the sheet. The painting gives no size in metres: the page picks
the height of each kind.

| frame | source size | what |
| --- | --- | --- |
| `grass-0` | 616 × 460 | a tuft of tall autumn grass, ochre, olive and rust blades, seed heads arching out |
| `grass-1` | 440 × 423 | a tuft of shorter curly grass, olive and orange, a few pale blue-white dabs of paint at its foot |
| `grass-2` | 836 × 491 | a plume of feathery seed grass, pale ochre and rose, leaning far to the right of its foot |
| `flower-0` | 224 × 465 | a flat round disc blossom, coral and rose rings, on a thin stem that winds in a loose spiral |
| `flower-1` | 422 × 419 | a clump of buds like sleeping eyes with lashes, ochre and orange, on short stems |
| `flower-2` | 324 × 449 | a flower of curled ribbon petals, violet and rose, on a thin stem with two leaves |
| `flower-3` | 496 × 430 | a low clump of round puffballs, pale yellow and peach, on thin wobbly stems |
| `lantern-0` | 506 × 445 | a bell-shaped lantern blossom, rose and amber, lit from within, hanging from a hooked stem that rises left of it |
| `lantern-1` | 306 × 493 | three small round amber seed lanterns, lit from within, hanging from a spiral stalk |

The lanterns are painted with their light inside, and there is no glow map. With `Emissive` alone a
sprite glows in its own colour all over, stem included, so give the lanterns a low `emissionIntensity`,
or add an `EmissiveMap` atlas laid out like `plants.webp` should only the bulbs glow.

**The leaves.** The single leaves and blossoms of `raw/leaves.webp`, each an island of paint larger than a
speck, the largest first, cut out with its soft edge, kept at half size. Each frame is untrimmed, the leaf
in the middle of its frame:

| frame | size | what |
| --- | --- | --- |
| `leaf-0` … `leaf-8` | about 110 to 145 × 110 to 150 | maple leaves with their stalks, turned every way: orange (`leaf-0`, `-1`, `-2`, `-4`, `-6`), orange-red (`leaf-5`, `-7`) and crimson (`leaf-3`, `-8`) |
| `leaf-9` … `leaf-11` | about 48 × 48 | small five-petalled blossoms, orange and yellow with a red edge and a dark heart |

**The ground.** `ground.webp`, 1024 × 1024, tiles without a seam on both axes and is made for about 6 m a
tile. It is a calm floor that lies under the grass, the flowers and the trees without competing with them:
broad low strokes of umber-ochre earth, moss worked into it in the same values, and fallen leaves, few and
large, in drifts. Nothing in it stands out alone.

**The sky.** `sky.webp`, 4096 × 2048, is three.js's equirectangular layout. The painting of
`raw/sky.webp` (1536 × 768), an evening sky with the sun just below the horizon, a golden afterglow, rose
clouds in long bands and violet higher up, is laid as the band around the horizon and stretched to the
full turn. A row of the painting becomes 1.25 rows of the picture, so its clouds stretch about 2.1 times as
far across as up. Its far blue hills and the dark forest in front of them sit on the horizon row (row
1024). There is no sun disc. The warmest part of the afterglow is in the middle column, which is towards +x
for an untouched texture (three.js maps u = 0.5 to +x, u = 0.75 to +z); turn the dome to put it where the
light of the demo comes from. The right edge fades over a tenth of the width into the mirror of the left
edge, so the two meet at −x. Above the painting, from about 50° up, the sky fades into the one colour of
its top rows, a lavender blue, and below the forest into a dark haze-blue, that of its bottom rows. The
first row is the one colour of the zenith, the last that of the nadir. It is near-lossless WebP, as the
ground is, because the lossy coder would open a seam at the border.

## hacker-wood

The wood of the demo `hacker-wood`, a painted horror: four torn tree species of black bark and old bone, planted as
GPU instances in one `.glb`; the painted floor under them; the thicket of flat painted plants between them; the hacker
in the clearing, one anime picture; the moon — and the glyphs of the serpents, a bitmap font. Three steps:

- **ComfyUI**, once and never in the build: the paintings in `hacker-wood/raw/`, 21 WebPs, with their prompts, seeds and
  models in `raw/source.json`.
- **`paint.mjs`** closes the paintings into tiles, takes their relief as normal maps, cuts and packs the thicket, and
  cuts the hacker and the moon.
- **Blender** builds the four species from seeded `bpy` code with the painted bark and bone on them, plants them and
  exports the `.glb`, the two pictures and their normal maps embedded.

| file | what |
| --- | --- |
| `generate.mjs` | paints, runs Blender, checks everything, writes the files out |
| `paint.mjs` | the pictures: tiles, normal maps, the thicket's atlas, the hacker, the moon |
| `blender_scene.py` | the entry Blender runs: clears the scene, builds and plants the species, exports |
| `models.py` | the four species, their uvs, their occlusion |
| `planting.py` | the lane and the planting |
| `raw/` | the curated paintings and `source.json` |

Blender writes `hacker-wood.glb` into `hacker-wood/.render-cache/` (ignored by git), and `--skip-render` reuses it.
Every random draw comes from `random.Random(20261222)` or a seed derived from it. The generator checks the nodes, the
extension and the count of every species' instances, the mesh of each (its primitives in the order `bark`, `bone`, each
with `NORMAL`, `TEXCOORD_0` and `COLOR_0`, no second uv set, its foot at y = 0, its height and triangles in their
bounds, at least 12 vertices in every eighth of its height, so `Glitch`'s eight bands slip on the model as on its
impostor), every place of the planting rules below, the size of the pictures and that of them and the `.glb` together, 9 MB at
most. It prints the measures of each species, from which the table below is written.

| file | size | what |
| --- | --- | --- |
| `hacker-wood.glb` | about 1.4 MB, at most 2 MB | four top-level nodes with `EXT_mesh_gpu_instancing` (in `extensionsUsed`, not required); two materials, `bark` and `bone`, each with a picture and a normal map, WebP, 1024² |
| `litter.webp`, `litter-normal.webp` | 1024² | dead leaves, a tile on both axes, and its relief (OpenGL, +y up) |
| `mud.webp`, `mud-normal.webp` | 1024² | cracked mud with bones in it, as above |
| `thicket.webp`, `thicket.json` | 2048² | the flat plants, a TexturePacker hash; straight alpha |
| `hacker.webp` | 1352 × 616 | the hacker on the laptop between stacks of monitors, straight alpha, cut off where they sit |
| `moon.webp` | 512² | the full moon, a disc in alpha |
| `glyphs.png` | 1024 × 512 | the characters of the serpents: white on clear, the coverage as alpha (see "The glyphs") |
| `glyphs.json` | | BMFont JSON of `glyphs.png`, one page, 94 chars, face `hacker-wood-glyphs` |
| `OFL.txt` | | the licence of the face the glyphs come from |

**The tiles.** A painting is closed along the cheapest seam through the overlap of its two edges, and the wide swings of
its brightness are evened out, or the tile would show. Bark is laid over its own mirror from top to bottom, since no
seam across its grain stays hidden; the uv of a limb therefore runs along it over a tile twice as long as it is wide.
The relief of a normal map is the brightness of the painting.

**The thicket.** The frames, their names those of `THICKET` in `paint.mjs`: `bramble`, `thorns`, `fern`, `agave` and
`grass`, which make the thicket; `skullcaps`, `bones`, `hand`, `pale-0`, `pale-1`, `eye`, `screen`, `screens` and
`cables`, which stand out in it; and `vines`, which hang. The foot of a plant is the middle of the bottom edge of its
frame, a vine hangs from the middle of the top edge. What is hot pink in `screen`, `screens`, `cables` and `hacker.webp`
is a lit screen: the page draws the code on it and lets it glow.

**The species.** Units are metres, y up. The top-level nodes `mawtree`, `clawtree`, `hollowtree` and `skullstalks` are
found by their names (`gltf.scene.getObjectByName()`). `GLTFLoader` builds a species of one material — `clawtree`, bark
alone — as an `InstancedMesh` of that name, a species of two as a group of that name with an `InstancedMesh` for each,
their copies the same; `count` is the number of copies. The mesh of a species stands at its own origin, its foot at
y = 0, and its face looks towards +z; the box and the radius below are those of the mesh, unscaled:

| node | copies (straight + tilted) | triangles | width × height × depth | bounding radius | least gap | lane clearance | what |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `mawtree` | 118 + 2 | 9932 | 9.2 × 13.2 × 11.4 | 7.40 | 6 | 3.8 | a huge split trunk on clawing roots, a long skull sunk between them, slanted hollow eyes and a torn maw with bone teeth above it, limbs that break their way outwards and fork into claws |
| `clawtree` | 2300 + 0 | 1885 | 4.2 × 11.6 × 4.7 | 5.98 | 1.5 | 1.5 | a kinked black trunk full of thorns, its twigs claws: the mass of the wood |
| `hollowtree` | 419 + 1 | 3518 | 4.0 × 7.5 × 4.0 | 4.29 | 3 | 2.2 | a burst stump, a hole with a torn lip in it and pale things nesting in the hole |
| `skullstalks` | 398 + 2 | 6207 | 2.9 × 8.0 × 2.5 | 4.12 | 2 | 1.6 | thin jointed stalks out of a knot of blades, each capped by a skull whose hem runs down in drips |

The vertex colour, a tint times the occlusion cast by rays in Blender, multiplies the painting; a socket, a maw and the
inside of a skull are black.

**The lane.** One closed curve that the generator and the page share; this section is its contract. On
the ground plane of the page, three.js's (x, z):

- θ in radians; `r(θ) = 13 + 3 sin 3θ` (10 to 16 m from the origin), the point `x = r cos θ`,
  `z = r sin θ`; the camera's height on it `1.7 + 0.4 sin(2θ + 0.7)`;
- the camera travels the lane by increasing θ — from +x towards +z, clockwise as seen from above —, one
  round in 96 s: `θ(t) = 0.35 + 2π t / 96`, t in seconds; a visitor arrives at t = 19 s, where nothing stands before
  the hacker, and stays there under reduced motion; the preview holds it at t = 52 s;
- `laneDistance(x, z)` is the ground distance to the closed polyline through the 720 points at
  `θ_k = 2π k / 720`, k = 0 … 719, the last joined to the first: the least distance to any of its
  segments, the distance to a segment that of the point's projection onto it, clamped to its ends;
- `CLEARING_RADIUS` = 7, `WOOD_RADIUS` = 95.

The translations of the instances in the `.glb` are already in this plane: a copy at translation
`(x, 0, z)` stands at the page's `(x, z)`, as the loader reads it, with no turn or mirror between.

**The planting.** Every copy stands on the ground (translation y = 0), inside `WOOD_RADIUS`, outside
`CLEARING_RADIUS`, at least its species' lane clearance off the lane, and every two copies at least the
mean of their species' least gaps apart. Its scale is uniform on its axes, 0.85 to 1.2. The wood is a wall: whole out
to 30 m from the middle, thinning to two fifths at 48 m, where the mist hides it, and to nothing over its last 20 m.
Beyond 34 m the species grow in groves of an 18 m noise. Between the lane and the clearing only `clawtree` and
`skullstalks` stand, and few, since they pass before the hacker. Set by hand before the darts: the five tilted copies;
nine `mawtree`s and `hollowtree`s right behind the lane, their faces turned to the middle; and eight `clawtree`s and
`skullstalks` that stand within 1 m of their clearance off the lane, so the flight brushes past them; with the darts'
own, 34 copies brush the lane (the check asks for six).

**The tilted copies.** Five copies lean, by the rule of `ImpostorField#plantFrom()`: their turned up axis
leans from +y by more than 0.5°. A page plants them with `straighten: false`, so they stay as they are.
Each stands 4 to 10 m off the lane, on its outer side, its top leaning across the line of sight from the lane:

| species | lean | where |
| --- | --- | --- |
| `mawtree` | 10° | θ 0.7, 6 m outside the lane |
| `mawtree` | 13° | θ 3.5, 6.5 m |
| `hollowtree` | 12° | θ 4.9, 5 m |
| `skullstalks` | 12° | θ 1.9, 4.6 m |
| `skullstalks` | 16° | θ 5.8, 4.8 m |

**The glyphs.** The characters of the serpents: printable ASCII, code points 33–126 (94 chars,
no space), of *Share Tech Mono* (Carrois Type Design, SIL OFL 1.1; `shared/fonts/share-tech-mono/`, fetched
once from `google/fonts`, `ofl/sharetechmono/`). Its licence reserves the font name 'Share'; the face of the
derived font is `hacker-wood-glyphs`, which does not carry it, and `OFL.txt` lies beside the files. The
generator builds the font by `buildBitmapFont({supersample: 4})`: every glyph is rasterized at 512 px/em
(`lib/ttf.mjs`, without anti-aliasing) and box-filtered 4 × 4 down to 128 px/em, so a pixel's alpha is its
coverage in sixteenths of 255 and its colour is white. Straight alpha as everywhere; the clear pixels are 0.
Load it with `linear` filtering, mipmaps and sRGB. The metrics, in pixels of the page:

| `info.size` | `lineHeight` | `base` | `xadvance` | the `M` | the page |
| --- | --- | --- | --- | --- | --- |
| 128 | 144 | 113 | 69 (monospaced, every char) | 57 × 91 at offset (6, 23) | 1024 × 512, glyphs 2 px apart |

A frame is the char's rectangle in the page, `BitmapFont.parse()` of the built library reads it (checked by
`src/demos/hacker-wood/glyphs.spec.ts`); the frame of a char is found by its code point — `glyphs.json` has no kerning pairs. The
generator checks the 94 chars, every glyph within the page, the `M` at least 70 px tall, the page at most
1024 × 1024 and at least a fifth of the edge pixels of the `M` between 0 and 255 in alpha.

## beast

The beast of `poster` in 2.5D, for the landing page and the 404 (`src/landing/beast.ts`), from `beast/generate.mjs`. What it shares with `gulper` is in `beast/creature.mjs` and, for Blender, in `beast/flesh.py`. Its
body of ink stays flat, its face is a sheet of sprites, and its two arms and four tentacles are a skinned model of at
most 10 000 triangles. **ComfyUI** made the curated sources under `beast/raw/` once, recorded in `raw/source.json`: the
painting enlarged, the arms cut free and modelled from their picture, the skin of the tentacles.

- **The ink** (`ink.mjs`) is the painting without arms, tentacles and face, closed where those covered it, with the
  paper edge of a sticker.
- **The face** (`face.mjs`) is the painted one without its pupil; the pupil, the lids and the mouths are drawn by code.
- **The flesh** (`blender_beast.py`): the tentacles are tubes along lines traced from the painting, with suckers; the
  arms get one closed skin, 2250 triangles each, and the colours of their model baked in. At rest a camera 36 units in
  front of the painting, 9.65 above the ground, sees what was painted, whatever the depth of a limb.
- **Dyed** as `poster` dyes this beast: green turns magenta, the rest violet.

A unit is 100 pixels of `raw/painting.webp`. The ground under the middle of the beast is the origin, +Z is towards the
viewer.

| file | is |
| --- | --- |
| `beast.glb` | one skinned mesh, one material with one picture (2048 × 2048, WebP), and the clips |
| `ink.webp` (1177 × 1536) | the body with its paper edge, the whole painting with 21 of its pixels more on every side |
| `face.webp`, `face.json` | cells of 400 × 400 on top of one another, each a square of 4.44 units: `none` (clear), `face`, `pupil` (in the middle of its cell, 0.355 below its place), `lid-half`, `lid-shut`, `mouth-open`, `mouth-laugh`, `mouth-tongue`, `mouth-ooh` |

What a scene needs of `beast.glb`:

| name | is |
| --- | --- |
| clip `idle` | 6 s, loops: it breathes twice, the tentacles swing, their ends curl, the fingers drum |
| clip `boo` | 2.4 s, once: it ducks, goes for the viewer with both hands, wriggles and sinks back |
| bone `body` | carries the arms; the ink above 9.5 units moves with it, on the ground nothing does |
| bone `face` | the middle of the cells of the face |
| `COLOR_0` | white is flesh, black has run into the ink; a viewer that multiplies it shows black shoulders |

## gulper

The second beast of `poster`, the eye in a mouth, in 2.5D as `beast` is, for the atlas and its shelf on the landing page
(`src/landing/gulper.ts`), from `gulper/generate.mjs`. Its one source is the painting enlarged, `gulper/raw/painting.webp`;
the skin of its tentacles is that of the beast, dyed cyan.

- **The body** (`ink.mjs`) is the painting without its two tentacles and its iris, closed where those were. The scene
  lets the painted head bulge out of the plane.
- **The mouth** (`face.mjs`) bites in three steps: the painted teeth, moved towards one another column by column, with
  lips drawn behind them. That is how the eye blinks.
- **The flesh** (`blender_gulper.py`): two tentacles, their ends run into ink, on the kit of `beast`.

A unit is 100 pixels of the painting, the origin the ground under the middle of the figure; the camera at rest is 36 units
in front of it, 10.62 above the ground.

| file | is |
| --- | --- |
| `gulper.glb` | one skinned mesh with the bones `body` and `face` and the clips `idle` (6 s, loops) and `boo` (2.4 s: it ducks, shoots up with both tentacles flung out, nods at three bites), as `beast.glb` has them |
| `ink.webp` (1177 × 1536) | the body with its paper edge, the whole painting with 21 of its pixels more on every side |
| `face.webp`, `face.json` | cells of 512 × 512, each a square of 8.6 units of the painting: `none` (clear, the painted open mouth), `iris` (in the middle of its cell), `bite-1`, `bite-2`, `bite-3` (shut) |

## landing

The art of the landing page of twopoint5d.dev, from `landing/generate.mjs`, `critter.mjs`,
`critter.lua` and `layers.mjs`: the critter, the three layers behind it in the layer stack, and the
bitmap font of the scroller and the labels.

**The critter**, the page's mascot: a one-eyed, tentacled blob, 16-bit arcade HD with a touch of
horror art — a black outline, a hue-shifted ramp of its body colour lit from the upper left with a
white-ish highlight, one big off-white eye with a black pupil, a glint and a few red veins, a lid
that blinks, a dark mouth band with off-white teeth grinning up at its ends, three stubby tentacles
that curl. `critter.mjs` paints every frame by code from a pose — the stretch of the body, its
lean, the lid, where the pupil looks, the angle, curl and length of each tentacle — in exactly the
colours of palette row 0. `critter.lua` lays the frames out in Aseprite through its Lua API — one
layer, the durations, a tag per animation, a slice `pivot` — and the generator exports the file:

```sh
aseprite -b critter.aseprite --sheet critter.png --sheet-type packed --shape-padding 2 \
  --merge-duplicates --data critter.json --format json-hash --list-tags --list-slices
```

The `.aseprite` file itself stays in a temporary directory; it is not an output. The output is the
same byte for byte on every run with the same Aseprite.

| file | size | what |
| --- | --- | --- |
| `critter.png` | 134 × 134 | the sheet: 13 frames of 32 × 32, untrimmed, two pixels apart; opaque or clear, in palette row 0 colours |
| `critter.json` | | Aseprite's json-hash, frame keys `"critter 0.aseprite"` … `"critter 12.aseprite"` in frame order, each with its `duration` (ms), with `meta.frameTags` and `meta.slices` |
| `critter-palette.png` | 10 × 5 | the palette: row 0 the green source colours, rows 1–4 the pink, yellow, orange and violet critter |
| `favicon.png` | 192 × 192 | the icon of the site, linked by every layout: the rest pose (frame 10) at six times its size, on a clear ground |

Load the sheet with `atlasAdapter: 'aseprite'` (or `AsepriteJson.parse()`) and
`["nearest", "srgb"]`, the palette as well with `nearest`, and draw at pixel zoom 1 or 2 only. The
critter faces **right** — its pupil looks that way; mirror it with `Flip`. Slice `pivot`: one key
at frame 0, bounds the whole canvas `{x: 0, y: 0, w: 32, h: 32}`, `pivot {x: 16, y: 31}` — the
pixel it stands on, the middle of the bottom row; as an anchor, (0.5, 1).

| tag | frames | direction | durations (ms) | what |
| --- | --- | --- | --- | --- |
| `hop` | 0–5 | `forward` | 80, 70, 110, 140, 110, 90 | crouch (squashed, the eye narrowed, the tentacles splayed), take-off (stretched, the tentacles pushed straight down), rise (the tentacles trailing), the top (the tentacles spread), fall (the eye wide, the tentacles reaching down), land (squashed flat) |
| `wobble` | 6–9 | `forward` | 150 each | the body leans left, upright, right, upright, the tentacles swaying a beat behind it and the pupil following |
| `blink` | 10–12 | `forward` | 2400, 60, 130 | open (the rest pose), half shut, shut — a seam with three lashes |

The hop squashes and stretches in place: the lift of a hop is the scene's to give. Every frame
stands with its lowest pixel on row 31 but frames 2–4, in the air, where the tentacles draw up
and the critter rises by 1, 2 and 1 pixels within its canvas. No tag repeats: a frame tag without
`repeat` loops.

**Colour variants by palette swap.** The five critters are one sheet drawn through `PaletteSwap`,
`paletteRow` 0 to 4. A tint was the other choice and loses: it multiplies everything, the eye,
the teeth and the outline included, and one grey ramp multiplied cannot give five ramps whose
shadows shift in hue. `critter-palette.png` has 10 entries, so `paletteSwap({colors: 10})`
compares exactly them; the default `PaletteSwap` (16) works as well and reads six texels more per
fragment. Entries 1–6 change from row to row; 0 and 7–9 are the same in every row. Every pixel of
`critter.png` is exactly one of the row-0 colours (checked by the generator). Entry 3 is the body
colour of the page's palette.

| entry | paints | row 0, green (source) | row 1, pink | row 2, yellow | row 3, orange | row 4, violet |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | outline, pupil, lid rim | `#000000` | = | = | = | = |
| 1 | body highlight | `#f2ffd2` | `#ffe0ec` | `#fffbe0` | `#ffe4d2` | `#f0e2ff` |
| 2 | body light | `#d8ff86` | `#ff8cb9` | `#fff071` | `#ff9a5c` | `#c68cff` |
| 3 | body | `#b6ff3b` | `#ff3d8b` | `#ffd400` | `#ff4a1c` | `#9b3dff` |
| 4 | body shadow | `#4fba3e` | `#c41f74` | `#e08600` | `#bf2216` | `#6424c8` |
| 5 | body deep shadow | `#1d6a4c` | `#6a1258` | `#8f3d12` | `#6b1226` | `#33157a` |
| 6 | mouth | `#0e2a26` | `#2a0822` | `#2e1206` | `#2a0610` | `#140828` |
| 7 | off-white: eye, teeth, glint | `#f5f5f0` | = | = | = | = |
| 8 | eye and teeth shade | `#bdb8cc` | = | = | = | = |
| 9 | veins | `#e0445c` | = | = | = | = |

**The layers** of the layer stack, behind the critter's plane: a night sky with a sick green moon,
a far city of muted violet silhouettes, a near city in black. 16-bit arcade HD like the critter —
hard pixels, a handful of colours per layer, gradients and the moon's glow in 4 × 4 ordered
dither, the edges of both cities lit on the side that faces the moon. `layers.mjs` paints them by
code, no Aseprite; every pixel is opaque or clear and one of its layer's palette (checked by the
generator).

| file | size | z | what |
| --- | --- | --- | --- |
| `sky.png` | 160 × 108 | −210 | opaque: a violet night sky darkening upwards, 17 stars (four with a cross of light), the moon at (116, 31) with radius 14 — pale sick green, lit from the upper left, seas and six craters — in a ring of glow, and two thin streaks of cloud, one across the moon's lower third |
| `city-far.png` | 160 × 108 | −120 | clear above the skyline, opaque below it: blocks, an office tower, a construction crane with its hook, a water tower, a radio mast with a dish; a few dim and warm windows, hot-pink blink lights on the crane and the two masts; the foot of the city sinks into a darker violet |
| `city-near.png` | 160 × 108 | −30 | clear above the skyline, opaque below it: black blocks with dark window grids, eleven windows lit in yellow or pink, a fire escape, a mast, an air conditioner, a rooftop sign `NO SIGNAL` in pink neon bleeding off the right edge with its I dead, a tag `2.5D` in acid green outlined in pink and dripping, power cables sagging across |

The three are the same size, so the planes line up: at pixel zoom 2 a layer is 320 × 216 CSS px,
which fits the stack's box on a 390 px phone and on the desktop. Load them with
`["nearest", "srgb"]` and draw at pixel zoom 1 or 2 only. Each city is clear along its top row and
opaque along its bottom row. The flat roof of the near city in its middle has its top row at
y = 80 and is free from x = 40 to 73: a critter of 32 × 32 standing there has its pivot on row 79,
its canvas between x = 40 and 73 — the preview stood it with its pivot at (57, 79).

| layer | palette |
| --- | --- |
| `sky.png` | night `#0b0614`, `#160b26`, `#2a1440`, `#3a1a55` (top to horizon); glow `#3a2f48`, inner glow `#4e5544`; stars `#8a7fa6`, `#f5f5f0`; moon `#55703a`, `#7f9c46`, `#adc962`, `#d0e888`, `#effcc0` (dark to light); cloud `#2c1a42`, its edge lit on the moon `#6a5f78` |
| `city-far.png` | shadow side and haze `#3b1d5d`, body `#4a2672`, lit edge `#62388f`, windows `#6c4398` and warm `#9b5c8f`, blink `#ff3d8b` |
| `city-near.png` | body `#0a0a0a`, details and dark windows `#17141d`, lit edge `#2a2036`; windows `#ffd400` / sill `#a67f00` and `#ff3d8b` / sill `#9c2258`; neon `#ff3d8b`, dead neon `#40142c`, its glow `#2a0d1f`; tag `#b6ff3b`, drips `#4fba3e`, outline `#ff3d8b` |

**The font** of the scroller and the labels:

| file | format | what |
| --- | --- | --- |
| `landing-8.fnt`, `landing-8.json`, `landing-8.png` (128 × 128) | BMFont | Press Start 2P at 8 px, white with a black outline: ASCII 32–126, `·` U+00B7, `←` U+2190, `→` U+2192, `−` U+2212 |
| `OFL.txt` | text | the licence of the font |

**`landing-8`** — face `landing 8`, `size=8 lineHeight=10 base=7`, 99 chars, every glyph advances
8 pixels. The capitals stand on the baseline at y = 7, descenders reach y = 8. The glyphs are white
`#ffffff` with a one-pixel black outline (8-neighbourhood), so `Tint` colours the letters and
leaves the outline black, and a glyph's box reaches one pixel beyond its cell: `xoffset` and
`yoffset` go down to −1. The arrows fill their cell up to column 7, so their outline reaches into
the next cell — a space after an arrow, as in `2D ART → 3D SPACE → …`, keeps it clear.

Press Start 2P has no minus sign. The generator draws U+2212 as 8 × 8 pixel art: the bar of the
font's `+` without its stem, row 3, columns 1–6 — the same pixels as its hyphen, as the plus is as
wide as the hyphen in this font; the generator checks it against the `+`. Write the labels with it
(`sky.png · z −210`), not with a hyphen, so the text stays the same in the page's HTML.

## poster

The figures the pages of the site are pasted up from, and the hero of the landing page, from
`poster/generate.mjs`. **ComfyUI** painted the curated sources once, ink on white: the human, the agent, two
beasts and the city under `poster/raw/`, each figure with its matte, recorded in `raw/source.json` with prompt and
seed. The generator needs Node and sharp alone.

- **Cut out.** The matte gives the body. The ink that flies free of it — splashes, thin lines —, which the network
  dropped, comes back by its darkness: on white paper that is its coverage.
- **Dyed.** Every pixel goes through a ramp picked by the hue it was painted in: the red armour of the agent turns
  acid, its visor magenta, the green of the beasts magenta and cyan, the gray of the ink violet and cyan. The ramps
  hold the colours of `src/styles/skin.css`; a colour changed there changes here.
- **Stuck on.** The single figures and the human of the hero get the white edge of a die-cut sticker.
- **Drawn by code.** The flames, seeded.

| file | is |
| --- | --- |
| `human.webp` (816 × 1100), `robot.webp` (826 × 1100), `beast.webp` (753 × 1100), `eye.webp` (788 × 1100) | the figures as stickers, trimmed |
| `hero/city@900.webp`, `robot@260.webp`, `human.webp`, `flames@-160.webp` | the layers of the hero, bottom first, each on the whole canvas of 2600 × 1300; the depth behind the plane of the figures stands in the name, as `StageArt` reads it |
| `hero-still.webp` (2600 × 1300) | the same layers, flat: what the hero shows without its scene. The splinters in front of it are meshes, `src/landing/heroShards.ts` |
| `social.jpg` (1200 × 630) | the still on the red of the hero: the picture of a link to the site, `src/components/site/PageMeta.astro` |
