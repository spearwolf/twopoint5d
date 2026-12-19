# Proposal: natural scattering — places that grow as a forest grows, seamless across squares

Status: **specified**

## 1. Goal

Both forest demos scatter their trees evenly: `scatterPalms()` (`palm-grove/scatter.ts`) throws darts
with a least distance into a disc and thins them towards its rim, and `plantForest()`
(`gale-wood/plant.ts`) draws the species of each place by a die. The guide's own examples spread a forest
by `Math.sqrt(Math.random())` over a disc (`docs/sprites.md`, "A forest of your own models",
"Impostors: a 3D object as a sprite"). The result looks like a tree nursery: the same density
everywhere, every species mixed with every other.

A forest grows otherwise: thickets and clearings, groves of one kind, old trees in the middle of a
grove and young ones at its rim, grass where the light reaches the ground. `Scatter` answers such
places, from a seed, for any rectangle of the ground — and the same places for the same ground
whichever rectangle asks, so that an endless field (`sprite-fields.md` §2.10) planted square by square
shows no seam.

What a reader should take away in one line, and what the catalog entry leads with: *`Scatter` answers
the places of a forest — groves, thickets and clearings — the same wherever you ask, for `plant()` and
for every square of an endless field.*

The measures of the goal:

- a forest of `Scatter` shows groves of one species and clearings at a glance, where a scatter by
  `Math.random()` shows an even mix;
- `placesWithin(a ∪ b)` is `placesWithin(a)` together with `placesWithin(b)` for two rectangles side by
  side, to the last bit, so a square planted on its own fits its neighbours;
- the same seed answers the same places on every machine and in every browser;
- an undergrowth follows its trees without a list of the trees: dense in the clearings, sparse under
  the crowns;
- `gale-wood` plants its trees, grass, flowers and lanterns through it (`sprite-fields.md` §8).

## 2. Concepts

### 2.1 Fields over the ground

Every decision `Scatter` makes reads a value at a point of the ground, never a list of what it placed
before. That is what makes it seamless: a point's answer does not hang on which rectangle asked.

- **Density**, a fractal noise over the ground (`density`): high in a thicket, low at its rim, below
  `clearings` none at all. Smooth, so a thicket thins out instead of ending at a line.
- **Groves**, the cells of a Voronoi diagram over jittered seed points (`groves`): each cell is one
  grove and takes one species, drawn by weight from the seed of its cell. Within `mix` of the border of
  two cells the species of the neighbour may stand too, so groves meet in a mixed band instead of a hard
  line. The distance to the middle of its cell is the **age** of a place: old in the middle, young at
  the rim.
- **Spacing**, the least distance between two places, between `spacing[0]` where the density is
  highest and `spacing[1]` where it is lowest: close in a thicket, single trees at its rim.
- **Size**, the scale of a place, within `scale`, larger with age where `scale.byAge` is set.
- **Turn**, a yaw from the hash of the place.

### 2.2 Candidates and the thinning

The ground is covered with a grid whose cells are `spacing[0] / √2` wide. Each cell holds one candidate
at a jittered point inside it, with a priority, both from the hash of the cell and the seed. A candidate
stands if

1. its density lets it — the density at its point against a second hash of its cell; and
2. no other candidate that its density lets stand lies within its spacing and has a higher priority.

That is a hard-core thinning by priority: a candidate's fate reads only the candidates within the
largest spacing around it, so `placesWithin()` looks that far beyond its rectangle and keeps what lies
inside. Two rectangles side by side answer the places of their union, and a square of an endless field
fits its neighbours.

### 2.3 Hashes, not `Math.random()`

Every hash is an integer hash over the coordinates of a cell and the seed (`Math.imul`, shifts, no
`Math.sin`), and the noise is built on it: the same bits on every engine. `Math.random()` is never read.

### 2.4 Layers that follow each other

An undergrowth is a `Scatter` of its own, with its own seed, spacing and species — grass, flowers,
lanterns —, that follows another `Scatter` in three ways, each optional:

- **`under: {scatter, shade}`** follows its density: the undergrowth's density is multiplied by
  `1 − shade · density of the trees`. A positive `shade` thins it where the trees stand dense — grass
  in the clearings —, a negative one thickens it there — plants of the shade. It reads the density
  field, not the places, so it stays seamless.
- **`avoid: {scatter, radius}`** keeps clear of the places of the other one: no candidate within
  `radius` of a tree — no grass standing in a trunk, as `gale-wood` keeps 0.8 m today (`TRUNK_CLEAR`,
  `plant.ts`).
- **`around: {scatter, from, to, weight}`** gathers near its places: the density rises by `weight` in
  the ring from `from` to `to` around each tree — lanterns at the foot of the trunks, as `gale-wood`
  sets them today (`LANTERN_REACH`).

`avoid` and `around` read the places of the other scatter within the rectangle widened by their reach;
those places are seamless by §2.2, so the undergrowth is too. A species may take its own `under`,
`avoid` and `around` (`species: {lantern: {weight: 1, around: {…}}}`), so grass, flowers and lanterns
of one undergrowth follow the trees each in their own way.

## 3. API

The names are those of the proposal; the build may sharpen them, and the guide states the final ones.

```ts
const trees = new Scatter({
  seed: 7,
  density: {scale: 180, octaves: 3, clearings: 0.3}, // a noise of 180 units a feature; below 0.3 none
  groves: {size: 60, mix: 8, species: {oak: 3, fir: 2, birch: 1}}, // cells about 60 units across
  spacing: [3, 9], // the least distance where it is densest, and where it is sparsest
  scale: {range: [0.7, 1.3], byAge: true},
});

const grass = new Scatter({
  seed: 8,
  density: {scale: 40, octaves: 2},
  under: {scatter: trees, shade: 0.8},
  spacing: [0.6, 1.4],
  species: {grass: 8, flower: 1}, // no groves: drawn by weight at each place
});

const places = trees.placesWithin(0, 0, 120, 120); // {x, z, yaw, scale, species, age}[], x and z within
forest.plant('oak', places.filter(({species}) => species === 'oak'));

trees.densityAt(40, 12); // 0 … 1, for a page that wants it too
```

- **`new Scatter(options)`**: `seed` an integer; `density`, `groves`, `under` optional — without them the
  ground is even, one species, as a plain hard-core scatter; `spacing` required; `species` either inside
  `groves` (one per cell) or beside it (drawn at each place by weight); `scale` and `heightAt` optional.
- **`placesWithin(x0, z0, x1, z1)`** answers the places in the rectangle, `x0 ≤ x < x1`, `z0 ≤ z < z1`,
  ordered by their grid cell, so the same rectangle answers the same list. `y` is `heightAt(x, z)` where
  given, 0 otherwise.
- **`placesOfSquare(col, row, size)`** is `placesWithin()` of the square `col`, `row` of a grid of `size`.
- **`squareJob(col, row, size)`** is the same work in steps: `job.step(deadline)` works until
  `performance.now()` passes `deadline` and answers whether it is done; `job.places` holds the answer
  then. `FieldSquares` drives it under the time budget of its map (`sprite-fields.md` §2.10), so a
  square of dense grass spreads over frames instead of stalling one. Answers match `placesOfSquare()`
  bit for bit. A page that wants it off the main thread runs `Scatter` in a worker: it imports nothing
  of three.js and nothing of the DOM.
- **`densityAt(x, z)`**, **`groveAt(x, z)`** — `{species, age}` — read the fields of §2.1 at a point.
- **`findPlace(x, z, radius, isFree)`** answers a place within `radius` of `(x, z)` where the density
  lets one stand and `isFree(x, z, spacing)` agrees, or `undefined`: a tree moved to a free spot, a new
  one planted by hand. Tried in the order of the candidates around the point, so the same call answers
  the same place. `hacker-wood` moves a glitched tree with it, asking its field whether the spot is
  free (`sprite-fields.md` §9.1).

## 4. How it works

`placesWithin()` walks the grid cells of its rectangle widened by `spacing[1]`, makes each cell's
candidate, keeps those the density lets stand, then thins them by §2.2 and returns those inside the
rectangle. The noise is a value noise of `octaves` octaves over the integer hash; the Voronoi cells take
the nearest of the jittered seed points of the 3 × 3 grove cells around a point. All of it is plain
arithmetic on numbers: no three.js, no allocation per candidate beyond the answer.

A square of 120 × 120 units at a spacing of 3 tests about 3 200 candidates; the grass of `gale-wood`, at a
spacing near 0.65, about 70 000, each against some 35 neighbours — millions of distance tests, tens of
milliseconds. That is why `squareJob()` exists: the work is cut at grid rows and resumed in the next
frame, and the cost of a square never lands in one frame. The thinning keeps the candidates of a square
in a grid of their cells, so a candidate meets only the cells within its spacing.

## 5. Module, refusals

A module of its own, `src/scatter/`, re-exported through its `public-api.ts`; no dependency on
three.js.

Refused, in the words of the library's rules (`AGENTS.md`, "Error and warning messages"):

- `new Scatter()`: a `seed` that is no whole number; a `spacing` whose values are not positive and
  finite, or whose first is larger than its second; a `density.scale`, `groves.size` or `mix` that is not
  positive and finite (`mix` 0 or more); `octaves` that is no whole number of 1 or more; `clearings` or
  `under.shade` outside 0 to 1; a species weight that is not positive and finite, or no species at all;
  a `scale.range` whose values are not positive and finite or out of order;
- `placesWithin()`: coordinates that are not finite, or a rectangle whose end lies before its start;
- `findPlace()`: a `radius` that is not positive and finite.

## 6. Approaches considered

- **A Poisson-disc sampler over the whole area** (Bridson): even and dense, but its places hang on the
  order it grew in, so a square planted on its own does not fit its neighbours — no endless field.
- **Darts per square with a margin**, as the demos throw them: seams where two squares' darts meet.
- **A density texture painted by hand**: the look a page wants, but a texture per scene and no endless
  ground; a page that has one passes it as `density` through a function of its own (§11).

Chosen: fields over the ground and a thinning by priority (§2.2), seamless by construction.

## 7. Phases

| phase | what | done when |
| --- | --- | --- |
| **A** — `Scatter` | the fields of §2.1, the thinning of §2.2, the hashes of §2.3, `placesWithin()`, `placesOfSquare()`, `squareJob()`, `densityAt()`, `groveAt()`, `findPlace()`; guide section, catalog entry, specs | the measures of §1 hold in the specs; a still of 10 000 trees for the guide (`docs/images/`, made by a browser test, no lookbook demo) shows groves and clearings; a job of the grass of §4 never works past its deadline by more than a grid row |
| **B** — layers | `under`, `avoid` and `around` of §2.4, per scatter and per species; the guide's recipe of a forest with its undergrowth | the grass of a still is dense in the clearings, sparse under the groves and never in a trunk, the lanterns gather at the trunks |

`gale-wood` takes it up in `sprite-fields.md` §8, after this proposal is built.

## 8. Tests

- Specs: the union of two rectangles answers the places of both, bit for bit, at every border, for a
  scatter with `under`, `avoid` and `around` as well; `squareJob()` answers what `placesOfSquare()` does; the same
  seed answers the same list twice, and another seed another; no two places closer than the spacing at
  either; no place where the density is below `clearings`; every place of a grove's middle of its
  species, mixed places only within `mix` of a border; `scale.byAge` larger in the middle; `under`
  thinner where the trees are dense; `findPlace()` answers a free place or `undefined`, the same twice;
  every refusal of §5.
- A spec that runs the hashes over fixed inputs and compares them with fixed outputs, so a change of
  engine that changes a bit fails.

## 9. Agent package

- **Catalog**: an entry for `Scatter`, "Good for" a forest, a field of rocks, a meadow that grows as
  nature does, an endless field; "Not for" places a level designer sets by hand.
- **`handRolled`**: `Math.sqrt(Math.random())`, the scatter over a disc — the guide's examples that use
  it move to `Scatter`, since the catalog's patterns stay off the code of the guides
  (`scripts/catalog/handRolledGuides.test.mjs`).
- **Skill**: the recipe "Your own 3D models with the sprite features" plants through `Scatter`.

## 10. Not built, and why

- **A count of places, a boundary of the area**: a forest has a density, not a number; a page that wants
  a disc or a count masks the density through `density.fn` (§11) or takes what a rectangle answers.
  `palm-grove` keeps its own `scatterPalms()`, as it keeps its own chunks (`sprite-fields.md` §1), and the
  meadow of `swaying-grass` is no forest.

- **Paths, rivers, roads** that clear a band through the forest: a page multiplies its own mask into the
  density through `density.fn` (§11) instead of a vocabulary of shapes in the library.
- **Slopes and altitude** as factors of the density: the ground of the library is flat; a page with a
  terrain folds its slope into `density.fn` and its height into `heightAt`.

## 11. Left to the builder

- `density.fn(x, z, noise)`, a function of the page that shapes or replaces the noise — a path, a
  painted mask, a slope —, and how it is told the noise it may shape;
- the noise itself — value noise or a gradient noise — as long as it stays on the integer hash of §2.3
  and its look holds the measures of §1;
- how `findPlace()` orders its tries around the point.
