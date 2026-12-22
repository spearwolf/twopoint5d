# hacker-wood, second look: painted horror

Agreed with the user on 2026-12-22, approach 1 of three. It replaces the look and every asset of the
lookbook demo `hacker-wood`; what the demo shows of the library — `plantFrom()`, the hand-over between
impostor and model, `pick()`, `Glitch` — stays.

## Why

The first build reads as smooth plastic: vertex colours alone, no texture, round shapes, shadows on a floor
too dark to show them, an empty clearing, a ball of characters. The user wants drama and horror, a worked-out
art style near the concept images in `docs/hacker-wood/`, far more light and shadow, textures, variety, and
a wood that is much, much denser.

## Goals

- **Trees**: jagged, torn silhouettes — thorns, claws for twigs, split bark, dripping skulls, hollow eyes —,
  modelled in Blender, with painted bark and bone textures, normal maps and baked occlusion.
- **Density**: a clearing of 7 m instead of 14, a lane 10 to 16 m from the middle instead of 15 to 33, a
  wood of 95 m in a thick haze with about 3 500 trees, and a thicket of painted 2D plants down to the lens.
- **Light**: a low cold moon that the camera circles into and out of, long hard shadows on ground and
  thicket, layers of mist, the laptop's magenta with the trunks' shadows fanning out of it.
- **Ground**: painted — roots, wet earth, leaves, bones, puddles. The neon grid survives only where it
  breaks through cracks.
- **The hacker**: a 2D anime billboard after the hoodie concept: blue hair, laptop, cables, second screens.
  It types, lifts its head and fires.
- **The characters**: serpents of green ASCII characters, with head, tapering body and a wriggle, that wind
  towards the visitor and strike past the lens. They light the ground and the trees they pass.

## Non-goals and limits

- No change to the library. A gap found on the way is recorded, not built.
- Trees cast shadows on the ground and on low plants, never on each other: impostors cannot. Baked occlusion,
  haze and darkness towards the roots stand in for it.
- No character or creature of an existing game; the concept images are the mood.
- Reduced motion keeps its rule: the camera stands and nothing flies at the visitor.

## Failure looks like

Soft round shapes, flat even colour, a floor that shows its tile, visible gaps between the trees, a figure
that reads as a sticker, characters that read as a cloud.

## Approaches

1. **Painted 3D plus a 2D thicket — chosen.** Keeps orbit, shadow and glitch; the bake takes maps and normals.
2. Everything as 2D cut-outs: nearest to the concept images, but cardboard under an orbiting camera, and
   `plantFrom()`, the point of the demo, goes.
3. Image to 3D out of the concepts: fast, but soft shapes with the light baked in.

## Left to the builder

Names and number of the species, all measures, the panel, the split of the page's modules, and which painted
source is kept.
