# Recipes: what to combine for a build

One section per build of the catalog (`catalog/kinds.yaml`, "I build …" in `CAPABILITIES.md`), and two
last ones any build may draw on: the scenery of a wide ground, and models of your own. Each lists the entries to combine **in the
order they are set up**, with their atlas pages, and the code of one guide section that shows the core
of it. The code is taken from the guides and compiles against the version this skill ships with.

Most recipes start from the same frame — a `Display`, a `StageRenderer` handed that display (a
`StageDirector` where layers change), a `Stage2D` with a projection, a `TextureStore` for the art
(see "A first sprite on a stage" in `SKILL.md`). Some code below shows a part on its own, with a
`Scene` or a renderer of its own; in an app the scene is `stage.scene` and the renderer
`display.renderer`:

- [The display](https://twopoint5d.dev/atlas/display/display/) — canvas, size, frame loop, pixel ratio.
- [The stage renderer](https://twopoint5d.dev/atlas/stages/stage-renderer/) — several stages in one frame, in order, on the frames of the display.
- [A stage](https://twopoint5d.dev/atlas/stages/stage-2d/) and its [projection](https://twopoint5d.dev/atlas/stages/projections/) — a `Scene` seen through a camera fitted to the canvas.
- [The texture store](https://twopoint5d.dev/atlas/textures/texture-store/) — one json catalog for every image, tile set and atlas.

## Endless 2D map

A tile map that scrolls without an end.

1. [Tile sets](https://twopoint5d.dev/atlas/textures/tile-sets/) — the grid sheet, as a `tileSet` item of the store; tile ids run row by row from the top left, from 1.
2. [Tile maps](https://twopoint5d.dev/atlas/tile-maps/tile-map/) — `Map2D` with a visibilitor (`CameraBasedVisibility` under a camera that looks down, `RectangularVisibilityArea` for a rectangle without a camera), a `TileSprites` mesh, a `Map2DTileRenderer` and a data provider.
3. [Orthographic and parallax projections](https://twopoint5d.dev/atlas/stages/projections/) — the view of the stage the map lies in.
4. [The pan control](https://twopoint5d.dev/atlas/controls/pan-control/) — the view moved by keys and a drag.
5. [Chunks of a map, found by a quad tree](https://twopoint5d.dev/atlas/tile-maps/chunk-quad-tree/) — the chunks of a Tiled infinite layer, tile ids out of base64.
6. [Renderables in a spatial hash grid](https://twopoint5d.dev/atlas/tile-maps/spatial-hash-grid/) — the things on the map, found by a rectangle.
7. [Parts of a tile map of one's own](https://twopoint5d.dev/atlas/tile-maps/tile-map-parts-of-your-own/) — a data provider, a tile factory or a visibilitor of your own.

- `map2d.update()` runs once per frame, before the scene is drawn; a view that stands still costs no pass over the tiles.
- The tile id `0` is a hole: no sprite.
- `TileSpritesGeometry` holds `100` tiles by default — build it for the most tiles the view shows at once, or the map has holes and the renderer warns.
- Whoever changes `fov`, `aspect`, `near`, `far` or `zoom` of the camera calls `camera.updateProjectionMatrix()` before the next `update()`.

Guide: [tile maps](https://twopoint5d.dev/docs/map2d/#a-map-under-a-camera), [defaults](https://twopoint5d.dev/docs/map2d/#defaults-and-how-they-play-together).

```ts check
import {
  CameraBasedVisibility,
  Map2D,
  Map2DTileRenderer,
  RepeatingTilesProvider,
  TileSprites,
  TileSpritesFactory,
  TileSpritesGeometry,
  TileSpritesMaterial,
  type TileSet,
} from '@spearwolf/twopoint5d';
import {PerspectiveCamera, Scene, type Texture} from 'three/webgpu';

declare const tileSet: TileSet<unknown>; // the tiles of the map, out of a TextureStore
declare const texture: Texture; // the image of that tile set

const scene = new Scene();
const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 4000);
camera.position.set(0, 350, 500);
camera.lookAt(0, 0, 0);

const map2d = new Map2D();
// tiles of 256 × 256, the grid centred on the origin of the map node
map2d.tileWidth = 256;
map2d.tileHeight = 256;
map2d.xOffset = -128;
map2d.yOffset = -128;
map2d.visibilitor = new CameraBasedVisibility(camera);

// repeated in both directions from (0, 0) on; the 0 in the middle is a hole
const tileData = new RepeatingTilesProvider([
  [1, 2, 1],
  [2, 0, 2],
  [1, 2, 1],
]);

// room for the most tiles the view shows at once
const tileSprites = new TileSprites(new TileSpritesGeometry(2000), new TileSpritesMaterial({colorMap: texture}));
const tileRenderer = new Map2DTileRenderer(new TileSpritesFactory(tileSprites, tileSet, tileData));
map2d.addTileRenderer(tileRenderer);

scene.add(map2d);

export function frame() {
  map2d.update();
  // … and render the scene with the camera
}

export {tileRenderer, tileSprites};
```

## Open world

A land in 3D without an edge, to walk, drive or fly over. Take the steps you need: each block stands
alone, works on a flat ground too, and meets the others through a function or a node.

1. [Terrain](https://twopoint5d.dev/atlas/open-world/terrain/) — the ground: write the land as a function, `(x, z) => height`: noise, a height map sampled, terraces. Everything else hangs on that one function: the ground that is drawn, the trees planted on it, the feet that walk over it. A flat world skips this step.

   ```ts check
   import {PlantingBudget, Terrain, TerrainMesh} from '@spearwolf/twopoint5d';
   import {color, mix, positionWorld, smoothstep} from 'three/tsl';
   import {MeshStandardNodeMaterial, type Object3D, type PerspectiveCamera, type Scene, type WebGPURenderer} from 'three/webgpu';

   declare const renderer: WebGPURenderer; // after await renderer.init()
   declare const scene: Scene;
   declare const camera: PerspectiveCamera;
   declare const hero: Object3D;

   export const heightAt = (x: number, z: number) => 25 * Math.sin(x / 140) * Math.cos(z / 110) + 4 * Math.sin(x / 31 + z / 23);

   export const budget = new PlantingBudget(3); // the milliseconds a frame spends on new land and new plants
   export const terrain = new Terrain({
     heightAt,
     budget,
     levels: [
       {tileSize: 80, view: 1120, texels: 64}, // a height every 1.25 units around the hero
       {tileSize: 320, view: 3200, texels: 20}, // one every 16 out to the haze
     ],
   });

   const material = new MeshStandardNodeMaterial({roughness: 1});
   const steep = terrain.normalNode(positionWorld.xz).y.oneMinus();
   material.colorNode = mix(color('#6d7350'), color('#6b625c'), smoothstep(0.05, 0.15, steep));
   const ground = new TerrainMesh(terrain, material);
   scene.add(ground);

   export function frame(seconds: number) {
     terrain.follow(hero.position.x, hero.position.z);
     budget.update(seconds);
     terrain.update(renderer); // from here on height() and the picture show the new land
     hero.position.y = terrain.height(hero.position.x, hero.position.z);
     ground.update(camera);
   }
   ```

   - What moves asks `terrain.height()`, what is planted takes `heightAt` itself.
   - Fog that closes before `view / 2` of the coarsest level hides where the land ends.
   - What else hangs on the place, a road or moisture, is a layer: `layers: {land: {fill(x, z, height, out) {…}}}`, read
     with `terrain.layerNode('land', positionWorld.xz)`.

2. What grows and stands on it: the recipe "Standing scenery over a wide ground" below, with two changes: every [`Scatter`](https://twopoint5d.dev/atlas/sprites/scatter/) takes `heightAt`, and the [`FieldSquares`](https://twopoint5d.dev/atlas/sprites/field-squares/) take the budget of the terrain. Their maps follow the hero as the terrain does.

   ```ts check
   import {FieldSquares, type ImpostorField, Map2D, Map2DTileRenderer, type PlantingBudget, RectangularVisibilityArea, Scatter} from '@spearwolf/twopoint5d';

   declare const heightAt: (x: number, z: number) => number;
   declare const budget: PlantingBudget;
   declare const forest: ImpostorField; // chunkSize 100, its species 'pine' added

   const pines = new Scatter({
     seed: 7,
     spacing: [5, 14],
     species: {pine: 1},
     heightAt,
     // none where the ground climbs more than 0.6 a unit
     density: {fn: (x, z, density) => (Math.hypot(heightAt(x + 1, z) - heightAt(x, z), heightAt(x, z + 1) - heightAt(x, z)) > 0.6 ? 0 : density)},
   });

   export const woods = new Map2D();
   woods.tileWidth = woods.tileHeight = forest.chunkSize;
   woods.visibilitor = new RectangularVisibilityArea(900, 900);
   woods.addTileRenderer(new Map2DTileRenderer(new FieldSquares(forest, {scatter: pines}, {budget})));

   export function follow(x: number, z: number) {
     woods.centerX = x;
     woods.centerY = z;
     woods.update(); // before budget.update()
   }
   ```

3. [Things in an endless world](https://twopoint5d.dev/atlas/open-world/object-squares/) — houses, wrecks, colliders, triggers, sounds: one function says what stands in a square of the ground, `ObjectSquares` calls it for the squares around the player and undoes them behind. The function runs again on every return, so it draws from the square's `random()`, never from `Math.random()`. Draw first, then ask what the player changed — a door opened, a crate broken, kept by you in a `Set` under `col`, `row` and an index —, since a draw left out moves all that follow; a second `ObjectSquares` over the same grid takes a `seed` of its own. A wire or a fence that ends in the next square asks `wrecks.randomOf(col, row + 1)` for that square's numbers. Positions are those of the world; objects go into `group`, everything else gets its way back through `onFree()`. No light in a `group`: each one that comes or goes has three.js build every lit material anew, a hitch of up to nearly a second; a fixed number of lights moves to the nearest lamps, or `renderer.lighting` is a `DynamicLighting` of three.js. Pushing the player out of the colliders, a neon city, triggers and sounds: [the guide](https://twopoint5d.dev/docs/open-world/#things-in-an-endless-world-objectsquares).

   ```ts check
   import {AABB2, Map2D, Map2DSpatialHashGrid, Map2DTileRenderer, ObjectSquares, type PlantingBudget, RectangularVisibilityArea} from '@spearwolf/twopoint5d';
   import type {Object3D, Scene} from 'three/webgpu';

   declare const scene: Scene;
   declare const budget: PlantingBudget; // the one the plants are under, or a new one
   declare const model: Object3D; // the wreck, loaded before the first frame

   const colliders = new Map2DSpatialHashGrid<{x: number; z: number; radius: number; aabb: AABB2}>(16, 16);
   const cleared = new Set<string>(); // the wrecks the player has removed

   const wrecks = new ObjectSquares(
     ({col, row, x, z, width, depth, group, random, onFree}) => {
       for (let i = 0; i < 3; i++) {
         const wreckX = x + width * random();
         const wreckZ = z + depth * random();
         const yaw = 2 * Math.PI * random();
         const id = `${col},${row},${i}`;
         if (cleared.has(id)) continue; // after the draws
         const wreck = model.clone();
         wreck.position.set(wreckX, 0, wreckZ);
         wreck.rotation.y = yaw;
         group.add(wreck);
         const collider = {x: wreckX, z: wreckZ, radius: 2, aabb: new AABB2(wreckX - 2, wreckZ - 2, 4, 4)};
         colliders.add(collider);
         onFree(() => colliders.remove(collider));
       }
     },
     {budget, seed: 7},
   );
   scene.add(wrecks.root);

   const map = new Map2D(); // need not be in the scene
   map.tileWidth = map.tileHeight = 80;
   map.visibilitor = new RectangularVisibilityArea(800, 800);
   map.addTileRenderer(new Map2DTileRenderer(wrecks));

   export function frame(player: {x: number; z: number}, deltaTime: number) {
     map.centerX = player.x;
     map.centerY = player.z;
     map.update();
     budget.update(deltaTime);
   }
   ```

4. [Water](https://twopoint5d.dev/atlas/open-world/water/) — one sheet the ground rises through. Hand it the height of the ground as nodes, tell it the sun and the wind, and move it once a frame. By its look it is a lake, a sea, a black street that mirrors its neon or a basin of sludge; nothing in the scene needs a `renderOrder`:

   ```ts check
   import {Water} from '@spearwolf/twopoint5d';
   import {type Node, type Object3D, type PerspectiveCamera, type Scene, Vector3} from 'three/webgpu';

   declare const scene: Scene;
   declare const camera: PerspectiveCamera;
   declare const boat: Object3D;
   declare const wader: Object3D;
   declare const meadow: Object3D;
   /** The height of the ground at a place, as nodes: `(xz) => terrain.heightNode(xz)`. */
   declare function groundHeight(xz: Node<'vec2'>): Node<'float'>;

   const lake = new Water({level: 0, groundHeight, shallow: '#2fa79a', deep: '#125a86'});
   lake.setSun(new Vector3(-0.5, 0.6, -0.6));
   lake.setWind(0.86, 0.51, 0.5); // with a `Wind` in the scene: (wind.x, wind.z, wind.strength), in every frame
   lake.unmirrored(meadow); // what nobody would miss in the mirror is not drawn twice
   scene.add(lake);

   export function frame(seconds: number) {
     lake.stir(wader.position.x, wader.position.z, 0.6); // told anew in every frame
     lake.update(camera, seconds); // after the camera has moved, before the draw
     boat.position.y = lake.height(boat.position.x, boat.position.z);
   }
   ```

   - Without a slope — a harbour, a tank — leave `groundHeight` out and give a `depth`; an `area` holds a pond in its place.
   - The mirror costs what the scene costs: `mirror: false` with a `sky` colour for a puddle or a slow GPU.
   - A sign brighter than white glows in the water too, under `createEmissiveBloom()`.

   Guide: [water](https://twopoint5d.dev/docs/open-world/#water-water), [its options](https://twopoint5d.dev/docs/open-world/#the-options-of-the-water).

5. [Shadows that follow the slope](https://twopoint5d.dev/atlas/sprites/ground-shadow-map/) — `new GroundShadowMap({nearHalf, middleHalf, farHalf, endless: true, heightAt})` with the height function of your land, `setSun()` towards the sun, `add()` for the fields planted on it and `addMesh()` for a pylon, a wreck, a wall. The ground reads `shadeAtPoint(positionWorld)`, never `shadeAt(positionWorld.xz)`, which finds the shadow beside the foot on a hill; grass and folk take `groundShade(shadows)` and read by their height themselves. The lower the sun, the larger `farHalf`. A flat world leaves `heightAt` out and reads `shadeAt()`. [Shadows that follow the slope](https://twopoint5d.dev/docs/open-world/#shadows-that-follow-the-slope) is the whole page.

6. [Gusts that run over the land](https://twopoint5d.dev/atlas/open-world/gusts/) — one `Wind` for all that stands, hangs or flies in it: `bendByWind(wind)` for sprites on their foot, `{weight: 'height'}` for models and impostors with `windHeight` set to their height, `{weight: 'hang'}` for banners and laundry; `gustNode()` for the ground and a flag, `gustAt()` for dust, a cape, a glider. `size` is about how far the gusts lie apart in units: 45 for a land in metres, about 10 for a roof or a street; in a world of pixels `bend` grows with it. Grass that also takes `bendByTracks()` needs `{weight: 'height'}`; what travels takes `sway: 0`. Guide: [gusts](https://twopoint5d.dev/docs/open-world/#gusts-that-run-over-the-land-wind).

   ```ts check
   import {bendByWind, defineMeshKind, FeatureMeshes, InstancePosition, Wind, Yaw} from '@spearwolf/twopoint5d';
   import {BoxGeometry, MeshStandardMaterial} from 'three/webgpu';

   const wind = new Wind({direction: [0.8, 0.6], strength: 0.3});

   // masts that give way in a gust, their foot at y = 0; rows of vertices along the height let them bend
   const Mast = defineMeshKind({features: [InstancePosition, Yaw, bendByWind(wind, {weight: 'height', bend: [0.05, 0.6]})]});
   const geometry = new BoxGeometry(0.2, 9, 0.2, 1, 12, 1).translate(0, 4.5, 0);
   export const masts = new FeatureMeshes(Mast, {
     parts: [{geometry, material: new MeshStandardMaterial({color: '#c8d0d4'})}],
     capacity: 200,
     uniforms: {windHeight: 9},
   });

   export function step(deltaTime: number, storm: number, glider: {x: number; z: number; push(x: number, z: number): void}) {
     wind.strength = storm; // 0 a breeze, 1 a storm
     wind.update(deltaTime); // once per frame, before what reads it
     const gust = wind.gustAt(glider.x, glider.z); // the same gust the masts bend in
     glider.push(wind.x * gust, wind.z * gust);
     masts.update();
   }
   ```

7. [Ground tracks](https://twopoint5d.dev/atlas/open-world/ground-tracks/) — prints that stay and fade, grass that bends out of the way. Name the kinds of prints once, leave one as a foot lands, and draw a wheel's out by the way it travelled, or its line breaks up into dots. With the `Wind` of step 6 the grass takes `bendByWind(wind, {weight: 'height'})` in place of the `wave()` here. Guide: [tracks](https://twopoint5d.dev/docs/open-world/#tracks-in-the-ground-groundtracks).

   ```ts check
   import {bendByTracks, defineSprite, GroundTracks, gridBase, AxisBillboardPlacement, InstancePosition, QuadSize, TextureColor, wave} from '@spearwolf/twopoint5d';
   import {color, mix, positionWorld} from 'three/tsl';
   import type {MeshStandardNodeMaterial, WebGPURenderer} from 'three/webgpu';

   declare const renderer: WebGPURenderer;
   declare const ground: MeshStandardNodeMaterial;
   declare const hero: {x: number; z: number; yaw: number; footLanded: boolean};
   declare const wheel: {x: number; z: number; lastX: number; lastZ: number};

   const tracks = new GroundTracks({
     size: 80,
     prints: {
       boot: {life: 60, radius: 0.16, depth: 1, push: 0.3},
       tyre: {life: 40, capacity: 3200, /* life · 40 units a second / 0.5 */ radius: 0.12, depth: 0.9, push: 0.3},
     },
   });

   // the ground shows the prints, the grass gives way
   ground.colorNode = mix(color('#8a8f7a'), color('#3d3a33'), tracks.at(positionWorld.xz).w);
   export const Grass = defineSprite({
     base: gridBase({columns: 1, rows: 4}),
     features: [InstancePosition, AxisBillboardPlacement, QuadSize, TextureColor, bendByTracks(tracks), wave({weight: 'height'})],
   });

   export function frame(seconds: number) {
     if (hero.footLanded) tracks.leave('boot', {x: hero.x, z: hero.z, yaw: hero.yaw});

     const [dx, dz] = [wheel.x - wheel.lastX, wheel.z - wheel.lastZ];
     const way = Math.hypot(dx, dz);
     // the direction and the length of the way since the last print; after a jump or a respawn set lastX and lastZ first
     if (way > 0.5) {
       tracks.leave('tyre', {x: wheel.x, z: wheel.z, yaw: Math.atan2(dx, dz), length: way});
       [wheel.lastX, wheel.lastZ] = [wheel.x, wheel.z];
     }

     tracks.follow(hero.x, hero.z);
     tracks.update(seconds, renderer); // before the scene is drawn; a still frame draws nothing
   }
   ```

8. [Grass field](https://twopoint5d.dev/atlas/open-world/grass-field/) — a meadow of single blades around the camera, on the terrain of step 1, in the `Wind` of step 6 and out of the way of the `GroundTracks` of step 7. The ground reads `turfNode(positionWorld)` in a `MeshBasicNodeMaterial`, since that colour is lit already; without it the meadow ends in a ring. All lengths but `area` count in blade heights: set `bladeHeight` first (0.12 a lawn, 1 a meadow, 2.6 maize) and leave `reach` and `density` alone. `update(camera)` comes in every frame after the camera has moved; without it nothing is drawn. A field that glows hands the glow of its ground over in `turfGlowNode()`. On a graphics unit inside a CPU start with `quality` at 0.25. Guide: [grass](https://twopoint5d.dev/docs/open-world/#a-meadow-of-single-blades-grassfield).

   ```ts check
   import {GrassField, type GroundTracks, type Terrain, TerrainMesh, type Wind} from '@spearwolf/twopoint5d';
   import {color, mix, positionWorld, smoothstep} from 'three/tsl';
   import {MeshBasicNodeMaterial, type Node, type PerspectiveCamera, type Scene, Vector3} from 'three/webgpu';

   declare const scene: Scene;
   declare const terrain: Terrain; // flat ground: leave `ground` out, or hand in its height
   declare const wind: Wind;
   declare const tracks: GroundTracks;

   // where it grows: a layer of the terrain that says where the road runs, 1 in its middle
   const grows = (xz: Node<'vec2'>) => smoothstep(0.55, 0.4, terrain.layerNode('land', xz).r);

   export const grass = new GrassField({
     ground: terrain,
     wind,
     tracks,
     bladeHeight: 0.8,
     height: grows,
     color: (_xz, up) => mix(color('#5d6a34'), color('#b3ab5e'), up), // from the root of a blade to its tip
   });
   grass.setSun(new Vector3(-0.5, 0.6, -0.4));
   scene.add(grass);

   const soil = new MeshBasicNodeMaterial();
   soil.colorNode = grass.turfNode(positionWorld, color('#6b5a45')); // the second colour, lit, where no grass grows
   export const ground = new TerrainMesh(terrain, soil);
   scene.add(ground);

   export function layOut(camera: PerspectiveCamera) {
     ground.update(camera);
     grass.update(camera); // after wind, tracks and camera, before the draw
   }
   ```

## Parallax scroller

Layers that move at different speeds behind the action.

1. [The display](https://twopoint5d.dev/atlas/display/display/) and [fullscreen](https://twopoint5d.dev/atlas/display/fullscreen/).
2. [Orthographic and parallax projections](https://twopoint5d.dev/atlas/stages/projections/) — a `ParallaxProjection`: what lies in front of the plane appears larger and moves faster, what lies behind smaller and slower; `getScaleFactor(d)` and `getParallaxFactor(d)` answer by how much.
3. [Stage art](https://twopoint5d.dev/atlas/stage-art/stage-art/) — the layers of a painted scene, each with a `depth`; at the rest of the camera the scene shows as painted, and once the camera moves the layers part.
4. [The camera rig](https://twopoint5d.dev/atlas/camera/camera-rig/) — moves the camera over that rest.
5. [Fixed-timestep simulation loop](https://twopoint5d.dev/atlas/display/fixed-timestep-loop/) — game logic that steps alike at every frame rate.

- `art.update()` runs after the stage's frame and before the draw — in a listener of `OnStageUpdateFrame`.
- `depth` counts artwork pixels behind the plane, below 0 in front of it.
- Pixel art scrolls on the plane instead: `pixelSnap` holds only the projection plane to whole pixels, so each layer lies on the plane of an `OrthographicProjection` and moves by its own share of the camera, rounded to whole pixels.

Guide: [depth under a parallax projection](https://twopoint5d.dev/docs/stages/#depth-under-a-parallax-projection), [a painted scene made deep](https://twopoint5d.dev/docs/stage-art/#a-painted-scene-made-deep).

```ts check
import {on} from '@spearwolf/eventize';
import {
  CameraRig,
  Display,
  OnStageUpdateFrame,
  ParallaxProjection,
  Stage2D,
  StageArt,
  StageRenderer,
  TextureStore,
} from '@spearwolf/twopoint5d';

const canvas = document.querySelector('canvas')!;
const display = new Display(canvas);
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 360}));
const store = new TextureStore(display.renderer);
store.parse({items: {kitchen: {atlasUrl: '/assets/kitchen.json', atlasAdapter: 'aseprite'}}});
const art = new StageArt(
  {store, id: 'kitchen'},
  {
    projection: stage.projection,
    only: ['wall', 'window', 'table', 'carafe5', 'ladle', 'steam'],
    // far behind the plane, still where it was painted at rest; the table stays on the plane
    layers: {wall: {depth: 900}, window: {depth: 600}},
  },
);
stage.scene.add(art);
art.set('steam', {depth: -80}); // in front of the plane

const rig = new CameraRig(stage);
display.onRenderFrame(({deltaTime}) => rig.step(deltaTime));
// in the frame of the stage, after its projection placed the camera and before the draw: reads
// the distance of the camera, then sorts and uploads
on(stage, OnStageUpdateFrame, () => art.update());
new StageRenderer(display).add(stage);

// the camera walks along the plane: the wall drifts, the steam passes in front
canvas.addEventListener('click', () => void rig.moveTo({position: [120, 0]}, 1.5));

await display.start();
```

## Platformer or top-down game

A figure that walks, turns and plays its animations through a level.

1. [The display](https://twopoint5d.dev/atlas/display/display/) and [orthographic projections](https://twopoint5d.dev/atlas/stages/projections/) — `fit: 'cover'` with the art's `height` and `pixelSnap: true`: one art pixel as a whole number of device pixels.
2. [The texture store](https://twopoint5d.dev/atlas/textures/texture-store/) and [Aseprite sheets](https://twopoint5d.dev/atlas/textures/aseprite-sheets/) — an atlas item whose json Aseprite wrote: the tags arrive as animations with the artist's timing, a Repeat of 1 as a one-shot, the slices per frame.
3. [Sprite kinds](https://twopoint5d.dev/atlas/sprites/sprite-kinds/) — a kind of one's own: the presets hold neither `Anchor`, `Flip` nor `Visible`.
4. [Animated frames](https://twopoint5d.dev/atlas/sprite-features/animated-frames/) — the shader picks the frame: `animId`, `animOffset = -now` to start now, the uniform `time`.
5. [Anchor](https://twopoint5d.dev/atlas/sprite-features/anchor/) — `setAnchorFromPivot()` stands the figure on its feet, through trimmed frames of every measure.
6. [Flip](https://twopoint5d.dev/atlas/sprite-features/flip/) — `flipX` faces where it walks, out of a sheet drawn facing one way.
7. [Showing and hiding sprites](https://twopoint5d.dev/atlas/sprite-features/visibility/) — `visible = 0` hides it with its size, frame and facing kept.
8. [Tile sets](https://twopoint5d.dev/atlas/textures/tile-sets/) and [tile maps](https://twopoint5d.dev/atlas/tile-maps/tile-map/) — the level, of any size: a data provider of one's own answers `0`, a hole, beyond its edges; `Map2D` lies on the XZ plane of its node, and `rotation.x = Math.PI / 2` turns it to face a side view.
9. [The frame of an animation at a time](https://twopoint5d.dev/atlas/animation/animation-frame-at/) — the frame on screen on the CPU, for a hit box out of its slices.

- `<canvas resize-to="window">` makes the window the size source: the game fills it and follows a resize ([sizes](https://twopoint5d.dev/atlas/display/display/)).
- `new StageRenderer(display).setClearColor(new Color('#101018'))`: a `StageRenderer` clears nothing by default, and wherever the level leaves the screen open the frames pile up.
- Movement takes `deltaTime` out of the frame event: seconds, the pauses of the display left out, cut at `display.maxDeltaTime`. A clock of one's own on `performance.now()` keeps counting while the tab sleeps.
- `flip`, `anim`, `anchor` and `visible` are static: a change reaches the GPU once `spritePool.touchVO(sprite, name)` names it.
- Under `'xy|bottom-left'` y points up; the floor at `y = 0` is where the anchor stands.

Guide: [a character in a level](https://twopoint5d.dev/docs/sprites/#a-character-in-a-level), [Aseprite sheets](https://twopoint5d.dev/docs/sprites/#aseprite-sheets), [animated frames](https://twopoint5d.dev/docs/sprites/#animated-frames).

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

## Menus and screens

A title menu, an options screen and a HUD, with transitions from one to the next.

1. [The stage director](https://twopoint5d.dev/atlas/director/stage-director/) — every screen a stage in a stack: `replace()` the title by the level, `push()` a pause menu over the frozen game, `pop()` it.
2. [Stage transitions](https://twopoint5d.dev/atlas/director/stage-transitions/) — fade, slide, dissolve, iris, a dip through a colour; `precompile()` the shapes ahead, so the first transition does not hitch.
3. [Atlases built at run time](https://twopoint5d.dev/atlas/textures/dynamic-atlas/) — the labels of every button in one canvas and one texture, a label redrawn in place when the focus moves.
4. [Picking](https://twopoint5d.dev/atlas/sprites/sprite-picking/) — the button under the pointer, asked of the GPU, under every fit of the view.
5. [Showing and hiding sprites](https://twopoint5d.dev/atlas/sprite-features/visibility/) — a closed window or an empty slot, size and frame kept.
6. [Nine-slice panels](https://twopoint5d.dev/atlas/sprite-features/nine-slice/) and [bitmap text](https://twopoint5d.dev/atlas/text/bitmap-text/) — panels whose borders keep their size, text in a pixel font.
7. [Fullscreen](https://twopoint5d.dev/atlas/display/fullscreen/) — `display.fullscreen.toggle()` in the click handler.

- One `DynamicAtlas` for every label, not a `CanvasTexture` per button: one texture, one draw call, and `upload(renderer)` in the frame copies the changed cells alone.
- A click into the world rather than onto a sprite maps the pointer through `projection.getViewRect()` ("From the pointer to the plane" in the stages guide), never through a `contain` fit worked out again.
- HTML over the canvas is as good for a menu of a few buttons: the director fades the stages behind it, the browser brings focus, keys and screen readers.

Guide: [the buttons of a menu](https://twopoint5d.dev/docs/stages/#the-buttons-of-a-menu), [from the menu into the game](https://twopoint5d.dev/docs/stages/#from-the-menu-into-the-game), [no hitch on the first transition](https://twopoint5d.dev/docs/stages/#no-hitch-on-the-first-transition).

```ts check
import {on} from '@spearwolf/eventize';
import {
  type Display,
  DynamicAtlas,
  FeatureSprites,
  OnStageUpdateFrame,
  SpritePicker,
  type Stage2D,
  TexturedSpriteKind,
} from '@spearwolf/twopoint5d';

declare const display: Display; // started: its renderer exists
declare const title: Stage2D; // an OrthographicProjection, 'contain' 640 × 360 around the origin, y up
declare const choose: (choice: string) => void; // e.g. director.replace(title, level, {effect, duration: 0.8})

const choices = ['Start', 'Options', 'Quit'];
const labels = new DynamicAtlas({width: 512, height: 256, padding: 2});
const draw = (text: string, focused: boolean) => (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, w: number, h: number) => {
  ctx.fillStyle = focused ? '#ffd23f' : '#2a2f45';
  ctx.fillRect(0, 0, w, h);
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = focused ? '#111' : '#fff';
  ctx.fillText(text, w / 2, h - 14);
};

const buttons = new FeatureSprites(TexturedSpriteKind, {capacity: choices.length, textures: {colorMap: labels.texture}, transparent: true});
title.scene.add(buttons);
const sprites = choices.map((text, i) => {
  const sprite = buttons.createSprite()!;
  sprite.setFrame(labels.add(text, draw(text, i === 0), {width: 200, height: 48}));
  sprite.setSize(200, 48);
  sprite.setPosition(0, 64 - i * 64);
  return sprite;
});

let focus = 0;
const setFocus = (next: number) => {
  if (next === focus) return;
  labels.redraw(choices[focus]!, draw(choices[focus]!, false)); // in place: no sprite is written to
  labels.redraw(choices[next]!, draw(choices[next]!, true));
  focus = next;
};

window.addEventListener('keydown', (event) => {
  if (event.code === 'ArrowDown') setFocus((focus + 1) % choices.length);
  if (event.code === 'ArrowUp') setFocus((focus + choices.length - 1) % choices.length);
  if (event.code === 'Enter') choose(choices[focus]!);
});

// the button under the pointer, asked of the gpu: no hit test against positions and sizes
const picker = new SpritePicker(display.renderer!);
const canvas = display.renderer!.domElement;
const buttonAt = async (event: PointerEvent) => {
  const pointer = {x: (event.offsetX / canvas.clientWidth) * 2 - 1, y: 1 - (event.offsetY / canvas.clientHeight) * 2};
  const hit = await picker.pick(title.camera!, pointer, [buttons]);
  return hit === undefined ? -1 : sprites.indexOf(hit.sprite);
};
canvas.addEventListener('pointermove', async (event) => {
  const i = await buttonAt(event);
  if (i >= 0) setFocus(i);
});
canvas.addEventListener('pointerdown', async (event) => {
  const i = await buttonAt(event);
  if (i >= 0) choose(choices[i]!);
});

on(title, OnStageUpdateFrame, () => {
  buttons.update();
  labels.upload(display.renderer!); // the changed cells alone, before the draw
});
```

## 2.5D strategy game

A strategy or simulation game on a tilted map.

1. [The display](https://twopoint5d.dev/atlas/display/display/) with [adaptive resolution](https://twopoint5d.dev/atlas/display/adaptive-resolution/) — a steady frame rate on a heavy scene.
2. [Tile maps](https://twopoint5d.dev/atlas/tile-maps/tile-map/) — the ground under a camera that looks down at it.
3. [Flat sprites and billboards](https://twopoint5d.dev/atlas/sprites/flat-sprites-and-billboards/) and [axis billboards](https://twopoint5d.dev/atlas/sprites/axis-billboards/) — units that stand upright and face the camera.
4. [Draw order](https://twopoint5d.dev/atlas/sprites/draw-order/) — `sortByViewDepth()` for sprites that blend.
5. [Shadows and reflections](https://twopoint5d.dev/atlas/sprites/shadows-and-reflections/) — a pass over the same sprites, two draw calls each.
6. [Picking](https://twopoint5d.dev/atlas/sprites/sprite-picking/) — which unit is under the pointer.
7. [Atlases built at run time](https://twopoint5d.dev/atlas/textures/dynamic-atlas/) — labels and names packed into one texture.
8. [A clear between two stages](https://twopoint5d.dev/atlas/stages/clear-stage/) — the HUD drawn over the world, not behind its depth.
9. [Stage masks](https://twopoint5d.dev/atlas/masks-and-post-process/stage-masks/) — a fog of war over the level.
10. [The camera rig](https://twopoint5d.dev/atlas/camera/camera-rig/) and [flights across a transition](https://twopoint5d.dev/atlas/camera/camera-flight/).
11. [Drawing on demand](https://twopoint5d.dev/atlas/display/drawing-on-demand/) — no draw while the scene stands still.
12. [Impostor fields](https://twopoint5d.dev/atlas/sprites/impostor-field/) with a [Scatter](https://twopoint5d.dev/atlas/sprites/scatter/) — forests, towns and rocks out of your own models, under a camera that tilts and zooms in; [impostors](https://twopoint5d.dev/atlas/sprites/impostors/) alone where it never comes near. The recipe "Standing scenery over a wide ground" below.

Guide: [picking](https://twopoint5d.dev/docs/sprites/#picking-which-sprite-is-under-the-pointer), [a fog of war](https://twopoint5d.dev/docs/stages/#a-fog-of-war-over-a-level).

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

## Boomer shooter

A fast first-person shooter with billboard enemies.

1. [The display](https://twopoint5d.dev/atlas/display/display/), [fullscreen](https://twopoint5d.dev/atlas/display/fullscreen/), [adaptive resolution](https://twopoint5d.dev/atlas/display/adaptive-resolution/).
2. [A stage](https://twopoint5d.dev/atlas/stages/stage-2d/) for the level.
3. [Fixed-timestep simulation loop](https://twopoint5d.dev/atlas/display/fixed-timestep-loop/).
4. [Texture classes](https://twopoint5d.dev/atlas/textures/texture-classes/) — `nearest` for pixel art, `repeat` for the textures of walls, floor and ceiling tiled across their planes.
5. [Axis billboards](https://twopoint5d.dev/atlas/sprites/axis-billboards/) — enemies that stay upright while they face the camera.
6. [Frame tables](https://twopoint5d.dev/atlas/textures/frame-table/) and [frames out of a table](https://twopoint5d.dev/atlas/sprite-features/table-frame/) — `tableFrame({views: 8})` picks the view the camera sees the enemy from.
7. [Flat sprites and billboards](https://twopoint5d.dev/atlas/sprites/flat-sprites-and-billboards/) and [frames out of an atlas](https://twopoint5d.dev/atlas/sprite-features/atlas-frame/) — signs, posters and decals flat on a wall, turned by `Yaw`, a frame of the atlas each, in one draw call.
8. [Tint](https://twopoint5d.dev/atlas/sprite-features/tint/) and [fade and flash](https://twopoint5d.dev/atlas/sprite-features/fade-and-flash/) — a hit flash, a glow; [emissive glow](https://twopoint5d.dev/atlas/sprite-features/emissive/) — a glow of its own, from `Emissive` and an `EmissiveMap`, bloomed alone by `stage.postProcess = createEmissiveBloom()` ([bloom](https://twopoint5d.dev/atlas/masks-and-post-process/bloom/)).
9. [Segments](https://twopoint5d.dev/atlas/sprites/segments/) — lasers and beams.
10. [Shadows and reflections](https://twopoint5d.dev/atlas/sprites/shadows-and-reflections/).
11. [Picking](https://twopoint5d.dev/atlas/sprites/sprite-picking/) — which enemy is under the pointer.
12. [A clear between two stages](https://twopoint5d.dev/atlas/stages/clear-stage/) — the HUD over the level.
13. [Bloom](https://twopoint5d.dev/atlas/masks-and-post-process/bloom/).

Guide: [directional frames](https://twopoint5d.dev/docs/sprites/#frames-out-of-a-table-tableframe), [axis billboards](https://twopoint5d.dev/docs/sprites/#axis-billboards).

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

## Adventure or escape room

A point-and-click adventure or escape room with scenes and hotspots.

1. [The texture store](https://twopoint5d.dev/atlas/textures/texture-store/).
2. [Stage art](https://twopoint5d.dev/atlas/stage-art/stage-art/) — painted rooms out of an Aseprite file, layer PNGs or a packed atlas, each layer posed in artwork pixels.
3. [Orthographic and parallax projections](https://twopoint5d.dev/atlas/stages/projections/) — the room fitted to the canvas.
4. [Picking](https://twopoint5d.dev/atlas/sprites/sprite-picking/) — the hotspot under a click; a click into a transparent texel falls through.
5. [Showing and hiding sprites](https://twopoint5d.dev/atlas/sprite-features/visibility/) — an item taken, a door opened.
6. [The stage director](https://twopoint5d.dev/atlas/director/stage-director/) and [stage transitions](https://twopoint5d.dev/atlas/director/stage-transitions/) — rooms, title, pause menu over the frozen game.
7. [The camera rig](https://twopoint5d.dev/atlas/camera/camera-rig/) and [looking through a camera](https://twopoint5d.dev/atlas/stages/camera-projection/) — the viewpoints of a `.glb`.
8. [Drawing on demand](https://twopoint5d.dev/atlas/display/drawing-on-demand/) — `drawing: 'on-demand'` on the director: a room that stands still draws nothing.

- Make each transition effect once and reuse it: the director keeps one graph per effect.

Guide: [stage transitions](https://twopoint5d.dev/docs/stages/#stage-transitions), [a click on a layer](https://twopoint5d.dev/docs/stage-art/#a-click-on-a-layer).

```ts check
import {Display, OrthographicProjection, Stage2D, StageDirector, StageRenderer, dissolve} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!);
const view = {width: 640, height: 360, fit: 'contain'} as const;

const stars = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
const title = new Stage2D(new OrthographicProjection('xy|bottom-left', view));
// a level of two stages, the world and its HUD — one layer for the director
const level = new StageRenderer()
  .add(new Stage2D(new OrthographicProjection('xy|bottom-left', view)))
  .add(new Stage2D(new OrthographicProjection('xy|bottom-left', view)));

// the director is the renderer of the display: it composes the stack in one pipeline, and draws
// a frame only when the picture changed — the stack, a transition, a texture of the store
const director = new StageDirector(display, {drawing: 'on-demand'}).setClearColor(new Color('#05060d'));
director.setStack([stars, title]); // bottom to top

// made once and reused: the director keeps one graph per effect
const effect = dissolve({scale: 4});

window.addEventListener('keydown', async (event) => {
  if (event.code !== 'Enter' || !director.has(title)) return;
  // only the slot of the title changes: the stars below stay as they are
  const transition = director.replace(title, level, {effect, duration: 0.8, easing: 'ease-in-out'});
  await transition.finished; // the stack is [stars, level]
});

await display.start();
```

## Demo effects

Visual effects and demoscene-style experiments.

1. [The display](https://twopoint5d.dev/atlas/display/display/).
2. [FeatureSprites](https://twopoint5d.dev/atlas/sprites/feature-sprites/) and [flat sprites and billboards](https://twopoint5d.dev/atlas/sprites/flat-sprites-and-billboards/).
3. [Waves](https://twopoint5d.dev/atlas/sprite-features/waves/) and [bitmap text](https://twopoint5d.dev/atlas/text/bitmap-text/) — a sine scroller.
4. [Tint](https://twopoint5d.dev/atlas/sprite-features/tint/) and [palette swap and colour cycling](https://twopoint5d.dev/atlas/sprite-features/palette-swap/).
5. [A grid base](https://twopoint5d.dev/atlas/sprites/grid-base/) and [segments](https://twopoint5d.dev/atlas/sprites/segments/) — sprites that bend, ropes and lasers.
6. [Draw order](https://twopoint5d.dev/atlas/sprites/draw-order/).
7. [Bloom](https://twopoint5d.dev/atlas/masks-and-post-process/bloom/), [post-processing pipelines](https://twopoint5d.dev/atlas/masks-and-post-process/post-processing/), [an effect on one stage](https://twopoint5d.dev/atlas/masks-and-post-process/stage-post-process/).
8. [Stage transitions](https://twopoint5d.dev/atlas/director/stage-transitions/), [a transition through a living matte](https://twopoint5d.dev/atlas/director/living-matte/), [transition effects of your own](https://twopoint5d.dev/atlas/director/transition-effects-of-your-own/), [stage masks](https://twopoint5d.dev/atlas/masks-and-post-process/stage-masks/).
9. [Geometries and meshes of vertex objects](https://twopoint5d.dev/atlas/vertex-objects/vertex-object-meshes/) — objects of your own over shared buffers.

- A sprite glows when its tint is above white and the bloom's `threshold` is `1`; the threshold compares luminance, so a saturated red or blue needs a larger factor.

Guide: [glow](https://twopoint5d.dev/docs/sprites/#glow-emissive-sprites-with-bloom), [a sine scroller](https://twopoint5d.dev/docs/text/#a-sine-scroller).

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

## Website visual

A visual or an interactive effect on a web page.

1. [The display](https://twopoint5d.dev/atlas/display/display/) — a panel of the page; `pauseOutsideViewport` stops the frames while the canvas is out of view.
2. [The stage director](https://twopoint5d.dev/atlas/director/stage-director/) with [drawing on demand](https://twopoint5d.dev/atlas/display/drawing-on-demand/) — `drawing: 'on-demand'` draws only when the picture changed.
3. [The stage renderer](https://twopoint5d.dev/atlas/stages/stage-renderer/) and [a frame loop of your own](https://twopoint5d.dev/atlas/stages/stage-renderer-host/) — when the page already runs a loop: a `FramePacer` beside the renderer you draw.
4. [Adaptive resolution](https://twopoint5d.dev/atlas/display/adaptive-resolution/) — beside drawing on demand it judges only the frames that drew.
5. [Looking through a camera](https://twopoint5d.dev/atlas/stages/camera-projection/), [camera tracks](https://twopoint5d.dev/atlas/camera/camera-track/) (a page that scrolls through a scene), [the camera rig](https://twopoint5d.dev/atlas/camera/camera-rig/), [flights across a transition](https://twopoint5d.dev/atlas/camera/camera-flight/).
6. A landscape behind the page — [impostor fields](https://twopoint5d.dev/atlas/sprites/impostor-field/), [sprite fields](https://twopoint5d.dev/atlas/sprites/sprite-field/), [natural scattering](https://twopoint5d.dev/atlas/sprites/scatter/): the recipe "Standing scenery over a wide ground" below.

- A `StageRenderer` handed the display draws every frame and asks no pacer: put the stages under a director with `drawing: 'on-demand'`, or draw the renderer from a frame handler with a `FramePacer`.
- What the director cannot see — a mesh moved outside a frame step, a model of your own loader — calls `director.frames.invalidate()`; the step that writes the uniform `time` answers `'steady'`.

Guide: [drawing on demand](https://twopoint5d.dev/docs/display/#drawing-on-demand), [a page that scrolls through a scene](https://twopoint5d.dev/docs/stages/#a-page-that-scrolls-through-a-scene).

```ts check
import {Display, OrthographicProjection, Stage2D, StageDirector} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

const display = new Display(document.querySelector('canvas')!, {pauseOutsideViewport: true, adaptiveResolution: true});
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left'));

// draws a frame only when the picture changed: the first frame, a resize, a change of the stack
const director = new StageDirector(display, {drawing: 'on-demand'}).setClearColor(new Color('#102030'));
director.show(stage);

// something changed the picture that the director cannot see: the next frame draws
document.querySelector('#next-room')!.addEventListener('click', () => {
  // … swap a texture, move a sprite …
  director.frames.invalidate();
});

await display.start();

export {director, display, stage};
```

## Standing scenery over a wide ground: a forest, a city, ruins, a meadow

Many standing objects out of a few models or pictures: trees and grass, the houses and lanterns of a
town, gravestones, statues, rocks, containers — planted once, or square by square around a camera that
travels without an end. The code below grows a forest, since it shows every part at once; a town takes the
same fields and leaves out the `Scatter` and the wind.

It fits where

- the objects **stand**: upright on the XZ plane, turned about their up axis alone. An impostor has no
  pictures from below, so tumbling asteroids are no fit;
- they **stay**: what moves every frame — units, vehicles, bullets — is [FeatureSprites](https://twopoint5d.dev/atlas/sprites/feature-sprites/) or [feature meshes](https://twopoint5d.dev/atlas/sprites/feature-meshes/), and an [impostor](https://twopoint5d.dev/atlas/sprites/impostors/) can be drawn there without a field;
- there are **many of a few kinds**: each species costs a bake and a sheet, so a landmark that stands once is a plain `Mesh`.

1. The places — a list of `{x, y, z, yaw?, scale?}`, from wherever the page has it: the grid of a city, a level file, a formula. For what grows or lies about, [natural scattering](https://twopoint5d.dev/atlas/sprites/scatter/): one `Scatter` for the trees, a second that follows it for the undergrowth; `placesWithin()` answers a rectangle, the same every time.
2. [Impostor fields](https://twopoint5d.dev/atlas/sprites/impostor-field/) — your own models, trees or houses alike: near the camera as the model, far off as an [impostor](https://twopoint5d.dev/atlas/sprites/impostors/) baked at load, one handle either way. `addSpecies()` and `plant()` per species; a wood laid out in Blender as GPU instances comes in with `plantFrom()`, without a `Scatter`.
3. [Sprite fields](https://twopoint5d.dev/atlas/sprites/sprite-field/) — your pictures: grass, flowers, bushes, lanterns, signs as billboards in chunks of the ground.
4. [Ground shadows](https://twopoint5d.dev/atlas/sprites/ground-shadow-map/) — of the models on the ground (`shadeAt()`; on hills `heightAt` and `shadeAtPoint()`) and on the grass (`groundShade()`). For the ground alone, `shadow: true` on the field is enough; never both, or the ground darkens twice.
5. [Waves](https://twopoint5d.dev/atlas/sprite-features/waves/) and [wind](https://twopoint5d.dev/atlas/sprite-features/wind/) — `weight: 'height'` for models, `'top'` for pictures, one strength for both layers; what does not sway leaves `wave()` out of its features. For gusts that are seen crossing the field, `bendByWind()` of a [`Wind`](https://twopoint5d.dev/atlas/open-world/gusts/) takes the place of `wave()` in both. [Light patches](https://twopoint5d.dev/atlas/sprite-features/light-patches/) drift cloud shadow over all of it.
6. [Dissolve](https://twopoint5d.dev/atlas/sprite-features/dissolve/) or [glitch](https://twopoint5d.dev/atlas/sprite-features/glitch/) — an object that comes or goes, near or far. `dissolveScale` counts per unit of the model and per quad of the impostor, so set it per `form`, as below, or the grain jumps at the hand-over.
7. [Endless fields](https://twopoint5d.dev/atlas/sprites/field-squares/) — a camera without a border: `FieldSquares` under a `Map2D` plants the squares around it and frees those behind, a `PlantingBudget` keeping each frame within its milliseconds. Same scatters, same fields; `plant()` goes, and the shadow map takes `endless: true`.

- `update()` once per frame, before the render: maps and budget first, then the fields, then the `GroundShadowMap`, which reads what the fields report.
- The foot of a model lies at `(0, 0, 0)` of its root.
- The scene's lights light the models, uniforms light the impostors: write the one into the other, as below, or a plain wall changes its brightness at the hand-over.
- `nearLimit` is how many objects are models at a time, over all species; the rest are impostors, however near: too few, and a house close by shows soft, frayed edges.

Guide: [natural scattering](https://twopoint5d.dev/docs/sprites/#natural-scattering-scatter), [fields of your own models](https://twopoint5d.dev/docs/sprites/#fields-of-your-own-models-impostorfield), [a wood out of Blender](https://twopoint5d.dev/docs/sprites/#a-wood-out-of-blender-plantfrom), [sprite fields](https://twopoint5d.dev/docs/sprites/#fields-standing-sprites-in-chunks-spritefield), [ground shadows](https://twopoint5d.dev/docs/sprites/#shadows-on-the-ground-groundshadowmap), [endless fields](https://twopoint5d.dev/docs/sprites/#endless-fields-fieldsquares).

Places of one's own — two rows of houses along a street, their fronts to it:

```ts check
import type {ImpostorField, ImpostorFieldPlace} from '@spearwolf/twopoint5d';

// a field without `wave()`, the species 'house' and 'shop' added as the trees below; a front looks along +Z
declare const town: ImpostorField;

const street: ImpostorFieldPlace[] = [];
for (let z = -280; z <= 280; z += 14) {
  for (const side of [-1, 1]) {
    street.push({x: side * 12, y: 0, z, yaw: (-side * Math.PI) / 2}); // yaw turns as Object3D.rotation.y does
  }
}
town.plant('shop', street.filter((_, i) => i % 5 === 0));
town.plant('house', street.filter((_, i) => i % 5 !== 0));
```

The forest, whole:

```ts check
import {
  AxisBillboardPlacement,
  bakeImpostor,
  defineSprite,
  Dissolve,
  groundShade,
  GroundShadowMap,
  ImpostorField,
  InstancePosition,
  lightOf,
  QuadBase,
  QuadSize,
  Scatter,
  SpriteField,
  TextureColor,
  TextureFactory,
  wave,
  windAt,
} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mix, mul, positionWorld} from 'three/tsl';
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Vector2,
  WebGPURenderer,
} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#cfe0e8');
const sky = new HemisphereLight('#fff6e0', '#4a5a3a', 1.5);
const sun = new DirectionalLight('#ffe2b0', 2.5);
sun.position.set(-40, 100, -30);
scene.add(sky, sun);
const camera = new PerspectiveCamera(50, 16 / 9, 0.5, 1500);

// 1. the places: oaks and firs in groves with clearings, the grass thick where they leave light
const trees = new Scatter({
  seed: 7,
  density: {scale: 180, clearings: 0.3},
  groves: {size: 60, mix: 8, species: {oak: 3, fir: 2}},
  spacing: [3, 9],
  scale: {range: [0.7, 1.3], byAge: true},
});
const tufts = new Scatter({
  seed: 12,
  density: {scale: 15, octaves: 2},
  spacing: [0.8, 1.6],
  under: {scatter: trees, shade: 0.9},
  avoid: {scatter: trees, radius: 0.8}, // no tuft in a trunk
  species: {grass: 1},
  scale: {range: [0.7, 1.3]},
});

// 2. the forest: each tree a model near the camera and an impostor far off, one handle either way
const forest = new ImpostorField({
  features: [wave({weight: 'height', axis: 'wind'}), Dissolve],
  chunkSize: 100,
  nearLimit: 150,
});
scene.add(forest);
forest.bindUniform('impostorSun', lightOf(sun));
// one light for both forms: a light of three.js counts by its colour times its intensity, over π
for (const [name, color, intensity] of [
  ['impostorSunColor', sun.color, sun.intensity],
  ['impostorSkyColor', sky.color, sky.intensity],
  ['impostorGroundColor', sky.groundColor, sky.intensity],
] as const) {
  const share = intensity / Math.PI;
  forest.setUniform(name, color.r * share, color.g * share, color.b * share);
}
const models = await new GLTFLoader().loadAsync('/assets/forest.glb');
const standing = trees.placesWithin(-300, -300, 300, 300); // some 3 500 trees
for (const name of ['oak', 'fir']) {
  const model = models.scene.getObjectByName(name)!; // its foot at the origin
  const sheet = await bakeImpostor(renderer, model);
  const species = forest.addSpecies(name, {sheet, parts: model});
  species.setUniform('waveHeight', 9); // the height of the model, where the sway is full
  // one grain of the dissolve for both forms: per unit of the model, per quad of the impostor
  species.setUniform('dissolveScale', 1, {form: 'model'});
  species.setUniform('dissolveScale', 2 * sheet.radius, {form: 'sprite'});
  forest.plant(name, standing.filter((place) => place.species === name));
}

// 3. the shadows of the forest, for the ground and for the grass
const shadows = new GroundShadowMap({nearHalf: 16, middleHalf: 192, farHalf: 1024});
shadows.setSun(sun.position); // towards the sun
shadows.add(forest);
const ground = new MeshStandardNodeMaterial({color: '#7d8a4e'});
ground.colorNode = mix(ground.color, new Color('#2a3a22'), mul(shadows.shadeAt(positionWorld.xz), 0.5));
scene.add(new Mesh(new PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), ground));

// 4. the meadow around the middle: pictures in chunks of the ground
const Tuft = defineSprite({
  base: QuadBase,
  features: [
    InstancePosition,
    AxisBillboardPlacement,
    QuadSize,
    TextureColor,
    wave({weight: 'top', axis: 'wind'}),
    groundShade(shadows),
  ],
});
const meadow = new SpriteField(Tuft, {
  chunkSize: 25,
  extent: 2, // how far a tuft reaches out of its foot, its sway included
  baseArgs: [0.5, 0.5, 0, 0.5], // the foot on the ground
  textures: {colorMap: await new TextureFactory(renderer, ['linear', 'mipmaps', 'srgb']).loadAsync('/assets/tuft.png')},
  alphaTest: 0.5,
});
scene.add(meadow);
const grass = tufts.placesWithin(-100, -100, 100, 100); // some 8 000 tufts
meadow.plant(grass, (tuft, _place, i) => tuft.setSize(0.8 * grass[i]!.scale, grass[i]!.scale));

// 5. the wind: one strength for both layers, each with an amplitude of its own
const {frequency, speed} = windAt(0.4);
forest.setUniform('waveFrequency', frequency);
forest.setUniform('waveSpeed', speed);
meadow.setUniform('waveFrequency', frequency);
meadow.setUniform('waveSpeed', speed);

// 6. a click dissolves the tree under the pointer, model or impostor
const raycaster = new Raycaster();
renderer.domElement.addEventListener('pointerdown', (event) => {
  const {left, top, width, height} = renderer.domElement.getBoundingClientRect();
  const pointer = new Vector2(((event.clientX - left) / width) * 2 - 1, -((event.clientY - top) / height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = forest.pick(raycaster.ray);
  if (hit) hit.handle.dissolve = 0.6;
});

renderer.setAnimationLoop((now) => {
  const angle = now * 0.00005;
  camera.position.set(Math.sin(angle) * 80, 15, Math.cos(angle) * 80); // above the crowns: 9 high, scaled up to 1.3
  camera.lookAt(0, 4, 0);

  // a gust swells the sway; frequency and speed stay, or the waves would jump
  const gust = 0.5 + 0.5 * Math.sin(now / 5000);
  forest.setUniform('waveAmplitude', windAt(gust, {amplitude: [0.2, 1.4]}).amplitude);
  meadow.setUniform('waveAmplitude', windAt(gust, {amplitude: [0.08, 0.5]}).amplitude);
  forest.setUniform('time', now / 1000);
  meadow.setUniform('time', now / 1000);

  forest.update(camera, renderer); // the pick of the near trees, the hand-over, the uploads
  meadow.update();
  shadows.update(camera, renderer); // after the fields it reads
  renderer.render(scene, camera);
});
```

## Your own 3D models with the sprite features

`FeatureSprites` draws your pictures, `FeatureMeshes` draws your models — with the same features. Many
copies of one model of your own — a forest of `.glb` trees, a field of rocks, the crates and lanterns
of a 2.5D scene, the near trees of an impostor forest — each placed, turned, sized, swaying, fading,
flashing or dissolving on its own, one draw call per part of the model however many copies.

1. [Feature meshes](https://twopoint5d.dev/atlas/sprites/feature-meshes/) — `defineMeshKind({features})` lists the features without a base, and `new FeatureMeshes(kind, {parts, capacity})` draws them on the parts: an `Object3D` out of a `.glb`, every visible `Mesh` under it a part, or a list of `{geometry, material}`. `InstancePosition` is required; `Yaw` and `InstanceScale` turn and size every copy. The materials stay yours and light the model.
2. [Natural scattering](https://twopoint5d.dev/atlas/sprites/scatter/) — where the copies stand: thickets and clearings from a seed, a `yaw` and a `scale` per place.
3. [Waves](https://twopoint5d.dev/atlas/sprite-features/waves/) — `wave({weight: 'height', axis: 'wind'})`: a tree sways by its height above its foot, a breeze or a storm by `waveAmplitude`, the wind turned by `windDirection`. `'top'` is the top of an image, and a mesh kind refuses it.
4. [Fade and flash](https://twopoint5d.dev/atlas/sprite-features/fade-and-flash/) and [tint](https://twopoint5d.dev/atlas/sprite-features/tint/) — they act on the lit colour, so a flash whitens a crate on its shady side too; a fade between 0 and 1 blends only where the source material is `transparent: true`.
5. [Dissolve](https://twopoint5d.dev/atlas/sprite-features/dissolve/) — a copy grows in or burns away through a noise, on an opaque material as well; `dissolve` 1 is gone, 0 whole. [Glitch](https://twopoint5d.dev/atlas/sprite-features/glitch/) breaks a copy up in bands with fringes instead, `glitch` 1 gone, 0 whole, the model and its impostor alike.
6. [Showing and hiding](https://twopoint5d.dev/atlas/sprite-features/visibility/) — `instance.visible = 0` hides one copy and keeps its place in the pool.
7. [Impostors](https://twopoint5d.dev/atlas/sprites/impostors/) — the far copies of the same object as sprites, thousands in one call. `InstancePosition`, `Yaw` and the `scale` of both read the same attribute names, so the hand-over writes the same `setPosition()`, `yaw` and `scale` into the model and into the sprite, and hides the form that leaves with `visible = 0`. An [ImpostorField](https://twopoint5d.dev/atlas/sprites/impostor-field/) does that hand-over itself — plant the objects once, and it draws the near ones as models and the rest as impostors.
8. [Writing a feature](https://twopoint5d.dev/atlas/sprite-features/writing-a-feature/) — a feature of your own that fills only the `mesh` and `color` slots runs on a sprite kind and a mesh kind alike: list it in both, and the effect is written once.

- The foot of the model lies at `(0, 0, 0)` of its root: a copy stands on its position. `yaw` is the only turn, about +Y.
- `capacity` is fixed; a full pool answers `undefined` from `createInstance()`. Call `update()` once per frame — it uploads what the copies wrote, for every part.
- The copies are placed in the shader: frustum culling is off on every part, and neither picking nor a raycaster hits a copy.
- Not for one model alone (a plain `Mesh` of three.js), nor for skinned characters or morph targets, which the constructor refuses.

Guide: [features on models of your own](https://twopoint5d.dev/docs/sprites/#features-on-models-of-your-own-featuremeshes), [waves](https://twopoint5d.dev/docs/sprites/#waves-sway-and-scroller), [dissolve](https://twopoint5d.dev/docs/sprites/#dissolve).

```ts check
import {
  defineMeshKind,
  Dissolve,
  FeatureMeshes,
  InstancePosition,
  InstanceScale,
  type MeshInstanceOf,
  Scatter,
  Visible,
  wave,
  Yaw,
} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGPURenderer} from 'three/webgpu';

const renderer = new WebGPURenderer({canvas: document.querySelector('canvas')!, antialias: true});
await renderer.init();
const scene = new Scene();
scene.background = new Color('#cfe3d0');
const camera = new PerspectiveCamera(45, 16 / 9, 0.5, 500);
camera.position.set(0, 25, 80);
camera.lookAt(0, 0, 0);
scene.add(new HemisphereLight('#fff6e0', '#4a5a3a', 1.5));
const sun = new DirectionalLight('#ffe2b0', 2.5);
sun.position.set(-20, 30, 10);
scene.add(sun);

// placed, turned, sized, hidden, swaying by the height, grown in through a noise
const Tree = defineMeshKind({
  features: [InstancePosition, Yaw, InstanceScale, Visible, wave({weight: 'height', axis: 'wind'}), Dissolve],
});

// where the oaks stand, some 1 100 of them, each with a turn and a size of its own
const places = new Scatter({
  seed: 7,
  density: {scale: 30, clearings: 0.2},
  spacing: [1.2, 3],
  species: {oak: 1},
  scale: {range: [0.7, 1.3]},
}).placesWithin(-60, -60, 60, 60);

const gltf = await new GLTFLoader().loadAsync('/assets/trees.glb');
const forest = new FeatureMeshes(Tree, {
  parts: gltf.scene.getObjectByName('oak')!, // every visible Mesh under it is a part: one draw call each
  capacity: places.length,
  uniforms: {waveHeight: 6, waveFrequency: 1 / 12, waveSpeed: 1 / 4}, // 6: the height of the oak
});
scene.add(forest);

const trees: MeshInstanceOf<typeof Tree>[] = [];
for (const {x, y, z, yaw, scale} of places) {
  const tree = forest.createInstance()!;
  tree.setPosition(x, y, z); // the foot of the oak
  tree.yaw = yaw;
  tree.scale = scale;
  trees.push(tree);
}

renderer.setAnimationLoop((now) => {
  const seconds = now / 1000;
  if (seconds < 3) {
    trees.forEach((tree, i) => {
      // tree i starts i / trees.length seconds in and grows in over two: dissolve from 1 to 0
      tree.dissolve = Math.min(Math.max(1 - (seconds - i / trees.length) / 2, 0), 1);
    });
  }
  // a breeze of 0.1 units, a gust every 20 seconds that swells to a storm
  const gust = Math.max(0, Math.sin((seconds / 20) * Math.PI)) ** 4;
  forest.setUniform('waveAmplitude', 0.1 + 1.1 * gust);
  forest.setUniform('time', seconds);
  forest.update(); // uploads what the trees wrote, for every part
  renderer.render(scene, camera);
});
```
