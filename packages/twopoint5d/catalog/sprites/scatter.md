---
id: scatter
title: Natural scattering — places that grow as a forest grows
topic: sprites
since: 0.29.0
exports:
  - Scatter
  - ScatterJob
  - ScatterOptions
  - ScatterPlace
  - ScatterGrove
  - ScatterUnder
  - ScatterAvoid
  - ScatterAround
  - ScatterSpecies
builds: [open-world, strategy-2-5d, website-visual]
demos: [gale-wood, hacker-wood]
guide:
  - sprites.md#natural-scattering-scatter
  - sprites.md#a-forest-that-grows-in-groves
  - sprites.md#a-forest-with-its-undergrowth
  - sprites.md#squares-steps-and-a-free-spot
  - sprites.md#the-options-of-a-scatter-and-what-is-refused
  - sprites.md#what-a-scatter-does-not-do
combinesWith:
  - id: terrain
    why: "One height function for both: a `Scatter` takes it as `heightAt`, so its trees stand on the hills the `Terrain` draws, wherever they are asked for."
  - id: field-squares
    why: "`{scatter}` as the places of a `FieldSquares`: each square a `Map2D` hands in is worked as a `squareJob()` row by row under the frame's budget and planted once whole, the forest growing around the camera without an end."
  - id: sprite-field
    why: "A meadow, a field of rocks or of lanterns planted from `placesWithin()` grows in thickets and clearings instead of an even spread — or as the undergrowth of a forest, thick in its clearings and gathered at its trunks —, and each place goes to `SpriteField#plant()` as it is."
  - id: impostor-field
    why: "A place carries the `species` of its grove, its `yaw` and its `scale`, so a forest of your own models is planted species by species, and the field's `forEachWithin()` is the `isFree` of `findPlace()`."
  - id: object-squares
    why: "A `Scatter` answers where rocks, huts or crates stand from a seed, so a square that comes back is set down as it was."
variants:
  - name: Groves
    description: "`groves` gives each cell of a Voronoi diagram one species, mixed within `mix` of a border, and `scale.byAge` makes the trees in its middle large."
  - name: A species per place
    description: "`species` beside the groves draws a species by weight at each place: a meadow of grass and flowers."
  - name: Undergrowth that follows its trees
    description: "A second `Scatter` follows the first: `under: {scatter, shade}` thins it where the trees are dense — a negative `shade` thickens it —, `avoid: {scatter, radius}` keeps it out of the trunks, `around: {scatter, from, to, weight}` gathers it in a ring at their foot, and a species entry `{weight, under?, avoid?, around?}` takes layers of its own; seamless across squares as the trees are."
  - name: Square by square, in steps
    description: "`squareJob()` works the places of a square grid row by grid row until a deadline, so a dense square spreads over frames."
  - name: A free spot
    description: "`findPlace()` answers a place near a point where the density lets one stand and the page's `isFree` agrees, or `undefined`."
    demo: hacker-wood
handRolled:
  - pattern: 'Math\.sqrt\(\s*(?:[\w.]*\.)?(?:\w*R|p?r)(?:andom|and|ng)(?:\.\w+)?\(\s*\)'
    says: places thrown evenly over a disc by your own dice
    hit: 'const distance = 60 * Math.sqrt(this.rng.next());'
    miss: 'const distance = Math.sqrt(dx * dx + dz * dz);'
---

`Scatter` answers the places of a forest — groves, thickets and clearings — the same wherever you ask,
for `plant()` and for every square of an endless field. It reads a density, the groves and a spacing at
each point of the ground, never a list of what it placed, so the same seed answers the same places on
every machine and two squares side by side fit to the last bit. It imports nothing of three.js and runs
in a worker as well.

## Good for

- A forest of a few species in groves of their own, with thickets and clearings, under a camera that
  flies over it.
- A meadow whose grass grows in patches, a field of rocks that thins out towards its rim.
- A meadow under a forest: grass thick in the clearings and thin under the groves, never in a trunk,
  lanterns or mushrooms gathered at the foot of the trees.
- The places of every square of an endless field, each answered on its own, without a seam.
- A tree moved to a free spot, or a new one planted by hand where the forest has room.

## Not for

- Places a level designer sets by hand — a wood laid out in Blender as GPU instances:
  `plantFrom()` of [Impostor fields](impostor-field.md).

## Saves you from

Darts thrown with a least distance into a disc and thinned towards its rim, a die per tree for its
species, a margin around each square and the seams where the darts of two squares meet, and a seeded
random of your own so that the forest comes back the same — and, for an undergrowth, a test of every tuft
against every trunk that has to agree at the border of two squares.
