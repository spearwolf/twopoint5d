# Proposal: pick targets — what is under this point of the screen

Status: **built** — see "Pointing at things" in [`docs/stages.md`](../stages.md); `src/picking/`,
its Vitest spec and `hot-path-allocations.picking.spec.ts`; the browser test
`packages/twopoint5d-testing/test/picking.test.js`; the catalog entry `catalog/stages/pick-targets.md`;
and the lookbook demo *pick targets: the specimen room after hours*, its art made by
`apps/lookbook/assets-src/pick-targets/`.

Where the build left the issue:

- targets carry no payload: the `id` is the key, and what a game hangs on a target lives in its own
  map by that id;
- `whenRegistered(ids, timeout)` is left out: `OnPickTargetsChanged` tells a test or a loader when the
  set changes, and the registry answers `get(id)`;
- the camera is not an option of a target: it is read from the stage at every call, so a `CameraRig`
  or a new projection need nothing of the registry;
- the projection cache compares numbers, not a string key: the 32 numbers of the camera's matrices,
  the view, a flag per target and the anchors' positions (§6); the checks of the point and the view
  are written out name by name, since a list of the names allocated an array per call wherever V8
  left the check un-inlined — as it does once a registry has seen two kinds of camera.

From [issue #55](https://github.com/spearwolf/twopoint5d/issues/55), which brings the idea out of a
private point-and-click game: every hotspot and puzzle part of five scenes, under mouse, keyboard
and touch, goes through one registry of semantic targets. This proposal builds it for the library:
`PickRegistry`, a module `picking` of its own. It complements [`SpritePicker`](gpu-picking.md), which
answers "which sprite" on the GPU; the registry answers "which *thing*" — a target with an id, a
label and a place in the keyboard order — for meshes, invisible hit boxes, anchors and sprites
alike.

## 1. Goal

| who | what they get | § |
| --- | --- | --- |
| a tap on a phone | the nearest target the player can *see* within 44 × 44 CSS px, when no hit box is under the finger | 3.2 |
| a click | the hit box the ray meets first, walls and furniture in front of it respected | 3.1 |
| a sprite target | the sprite under the pointer, pixel-exact through a `SpritePicker`, merged with the ray by depth | 3.3 |
| a stack of stages | the pick on the top layer of a `StageDirector` that has targets | 3.4 |
| DOM markers, a focus ring, a screen reader | `project()` — the screen positions of the visible targets, cached for every frame; `screenBounds()`; `focusOrder()` | 4 |
| a drag | `stagePoint()` — the pointer on the plane of the target, at the depth of its anchor | 4 |

Not a goal: hover states, a focus manager, DOM markers themselves. The registry answers where and
what; the page draws.

## 2. API

```ts
/** A point of the view in CSS pixels, from its top-left corner — `offsetX`/`offsetY` of a pointer event. */
interface PickScreenPoint { readonly x: number; readonly y: number }
/** The size of the view in CSS pixels — a `DOMRect`, `canvas.getBoundingClientRect()`, a `Display`. */
interface PickViewSize { readonly width: number; readonly height: number }
/** What a target lives on: a `Stage2D`, or anything with a camera. */
interface PickStage { readonly camera: Camera | undefined }

interface PickTargetOptions {
  id: string;                         // unique in the registry
  stage: PickStage;
  anchor: Object3D;                   // its world position: tolerance, projection, depth, drags
  hitObjects?: readonly Object3D[];   // what the ray tests; may be invisible
  sprites?: FeatureSprites<any>;      // a sprite target (§3.3); needs a registry with a picker
  sprite?: object;                    // one handle of `sprites`; default: any sprite of the mesh
  label?: string;                     // default: the id
  order?: number;                     // keyboard order, default 0; ties keep the order of registration
  enabled?: () => boolean;            // default: always
  draggable?: () => boolean;          // default: never
}

type PickTarget = Readonly<Required<Omit<PickTargetOptions, 'sprites' | 'sprite'>>> &
  {readonly sprites: FeatureSprites<any> | undefined; readonly sprite: object | undefined};

interface PickHit {
  readonly target: PickTarget;
  readonly via: 'ray' | 'tolerance' | 'sprite';
  readonly point: Vector3;            // where the ray met it, or the anchor
  readonly sprite?: SpritePick;       // via 'sprite'
}

interface ProjectedPickTarget { readonly target: PickTarget; readonly x: number; readonly y: number }
interface PickBounds { readonly left: number; readonly top: number; readonly width: number; readonly height: number }

class PickRegistry {
  constructor(options?: {tolerancePx?: number /* 44 */; picker?: SpritePicker});
  readonly tolerancePx: number;
  readonly picker: SpritePicker | undefined;

  register(options: PickTargetOptions): () => void;       // the function unregisters
  unregister(id: string): boolean;
  get(id: string): PickTarget | undefined;
  targets(stage: PickStage): readonly PickTarget[];        // every target of the stage, in focus order
  focusOrder(stage: PickStage): PickTarget[];              // the enabled ones, in focus order
  registerOccluders(stage: PickStage, objects: readonly Object3D[]): () => void;

  pick(stage: PickStage | StageDirector, point: PickScreenPoint, view: PickViewSize): PickHit | undefined;
  pickAsync(stage: PickStage | StageDirector, point: PickScreenPoint, view: PickViewSize): Promise<PickHit | undefined>;
  project(stage: PickStage, view: PickViewSize): readonly ProjectedPickTarget[];
  stagePoint(id: string, point: PickScreenPoint, view: PickViewSize, target?: Vector3): Vector3 | undefined;
  screenBounds(id: string, view: PickViewSize, target?: PickBounds): PickBounds | undefined;
  invalidate(): void;

  get isDisposed(): boolean;
  dispose(): void;
}

const OnPickTargetsChanged = 'pickTargetsChanged'; // (registry) after register, unregister, occluders

interface IPickTargetsChanged {
  [OnPickTargetsChanged](registry: PickRegistry): void;
}
```

Usage:

```ts
const picks = new PickRegistry();
picks.register({id: 'drawer', label: 'Drawer', stage: room, anchor: drawerAnchor, hitObjects: [drawerHitBox], order: 3, enabled: () => !drawer.open});
picks.registerOccluders(room, [roomScene]);

canvas.addEventListener('pointerdown', (event) => {
  const hit = picks.pick(room, {x: event.offsetX, y: event.offsetY}, canvas.getBoundingClientRect());
  if (hit) open(hit.target.id);
});
```

The camera comes from the stage at every call (`stage.camera`), so a `CameraRig`, a new projection
or a camera assigned by hand need nothing of the registry. A stage without a camera picks nothing
and projects nothing.

The point and the view are in CSS pixels, as pointer events and the layout give them. A view
counts as the whole picture of the stage — a `Stage2D` fills its container. A `Display` serves as the
view while its `pixelZoom` is 0; with a `pixelZoom` its `width` is in buffer pixels, and the canvas'
rect is the view to pass.

## 3. One pick

### 3.1 The ray

A ray from the camera of the stage through the point (`Raycaster#setFromCamera()`), tested against
the hit objects of the enabled targets of the stage and against its occluders. The nearest
intersection decides:

- a hit object of a target: that target, `via: 'ray'`, `point` where it was met;
- an occluder that **belongs to the anchor** of an enabled target — the anchor itself, one of its
  ancestors (the visible mesh of the drawer, with the anchor among its children) or one of its
  descendants (the meshes of a group that is the anchor): that target, `via: 'ray'`; a tap on what
  one sees of a thing picks the thing;
- any other occluder: no ray hit; the tolerance (§3.2) decides.

Hit objects are tested whatever their `visible`: a hit box is usually invisible. Occluders follow
the picture: an object with `visible = false`, or under a parent with it, occludes nothing, and
neither does an object with `userData.seeThrough === true` (light shafts, glass, haze) or its
subtree, nor a `FeatureSprites` mesh, whose vertices the shader places and three's raycaster does
not see. Under a perspective camera the ray starts at the camera's `near`, so what lies before the
near plane — drawn nowhere — neither hides nor takes a pick. The world matrices of the camera, the hit objects and the occluders are brought up to date
before the test (`updateWorldMatrix(true, …)`), so a pick between two frames sees where things are;
those of the occluders once per call of `pick()`, `pickAsync()` and `project()`, since they do not
change between the targets of one call.

### 3.2 The tolerance

Without a ray hit, the registry projects the anchor of every enabled target of the stage into the
view. An anchor counts when it lies inside the view and between the near and the far plane, and its
screen position lies within the square of `tolerancePx` around the point (half of it to each side,
in x and in y). The candidates are tried by their distance from the point, nearest first; the first
one the camera **sees** wins, `via: 'tolerance'`, `point` its anchor.

An anchor is seen when no occluder lies on the ray from the camera to it before it: a ray through
the anchor's screen position, the nearest occluder hit closer than the anchor by more than
10⁻⁴ of its distance hides it. The occluders that never hide a target: what belongs to its anchor —
the anchor, its ancestors and its descendants, as in §3.1 — and its own hit objects (the anchor sits
inside the drawer), the invisible and the see-through ones.
Hit objects of other targets do not occlude — they are invisible boxes, not scenery.

44 CSS px is the size the platform guidelines give for a touch target (Apple 44 pt, Google 48 dp);
`tolerancePx` is a finite number above 0.

### 3.3 Sprites

A target with `sprites` is a sprite target. Its sprites are drawn by the shader, so the ray cannot
see them; `pickAsync()` asks the GPU through the registry's `SpritePicker`:

1. The picker draws the meshes of the enabled sprite targets of the stage (each mesh once) under the
   point. Once it has answered, the camera is read from the stage again and the ray (§3.1) runs, on
   the targets and their `enabled()` as they are then. A hit of the picker names a mesh and a handle; the first enabled target in focus order whose `sprites`
   is that mesh and whose `sprite` is that handle or unset is the sprite target.
2. Its depth is the distance of its anchor along the pick ray. The sprite target counts if no
   occluder, under the rules of §3.2, lies in front of that depth, and wins against the ray hit if
   it is not farther than the ray hit; `via: 'sprite'`, `point` its anchor, `sprite` the
   `SpritePick`.
3. Without a winner from 1–2, the ray hit; without one, the tolerance (§3.2), in which sprite
   targets take part by their anchors as every target does.

`pick()` is synchronous and does not draw: in it a sprite target is a target of the tolerance alone.
`pickAsync()` of a stage without enabled sprite targets answers what `pick()` answers, without a
draw. A registry without a picker refuses a sprite target at `register()`. The picker stays the
caller's.

### 3.4 Through a `StageDirector`

`pick(director, …)` and `pickAsync(director, …)` walk the director's `stack` from the top down:

- a layer with no enabled target is passed over — a backdrop or an empty overlay does not take the
  pick;
- a frozen layer (`director.isFrozen()`) and a layer one of the running transitions brings or takes
  are passed over: a picture held still, or one that fades, takes no pick;
- otherwise the layer is picked as a stage (§3.1–3.3). A hit is the answer. Without a hit, a layer
  with a mask (`director.maskOf()`) lets the walk go on — the mask may leave the layer below
  visible —, and a layer without a mask ends it: it covers the view.

A layer is a stage the registry knows by identity: a `Stage2D` of the stack. A `StageRenderer` as a
layer has no targets of its own and is passed over.

## 4. Projection, bounds, focus, drags

`project(stage, view)` answers the visible enabled targets of the stage with the screen position of
their anchors in CSS px, in focus order: inside the view, between near and far, not occluded (§3.2).
The answer is cached per stage. The cache holds while all of these are unchanged: the camera object,
its world matrix and its projection matrix, the view size, the enabled set (each `enabled()` is
asked), the world position of every anchor, and the version of the registry, which `register()`,
`unregister()`, `registerOccluders()`, the function it gives back and `invalidate()` raise. A cache
hit allocates nothing; the array and its entries are the registry's and are written anew by the next
miss of the stage — read it before the next call, or copy it. What the registry cannot see —
occluders that moved or changed their `visible` — needs `invalidate()`.

`screenBounds(id, view, target?)` answers the box of the target on the screen in CSS px: the
projected corners of the world box of its hit objects (`Box3#expandByObject()`), clamped to nothing
— a box partly outside the camera's range of depth answers the box of the corners inside it, a box
wholly outside `undefined`; a target without hit objects answers the square of `tolerancePx` around its anchor,
`undefined` while the anchor is not between the near and the far plane — the test of `project()`. Occlusion is not asked.

`focusOrder(stage)` answers the enabled targets of the stage sorted by `order`, ties by the order of
registration, in a new array — for a focus cycle, `Tab` and the arrow keys. `targets(stage)` answers
all of them, enabled or not, in the same order.

`stagePoint(id, point, view, target?)` answers the point of the world under the pointer on the plane
through the anchor of the target that faces the camera (its normal the camera's view direction):
the pointer moved by a drag, at the depth of the thing dragged, under any camera, also beyond the
edge of the view, where a drag with a captured pointer goes. `undefined` for a view without an area,
when
the ray runs parallel to the plane or the plane lies behind the camera. It does not ask
`draggable()`; the caller asks it when the drag starts.

## 5. Refusals, ownership, disposal

Every refusal throws and leaves the registry as it was (`AGENTS.md`, "Invalid input is refused"):

- `new PickRegistry()`: `tolerancePx` not a finite number above 0; a `picker` that is no
  `SpritePicker`.
- `register()`: options that are no object; an `id` that is no non-empty string, or one already
  registered; a `stage` that is no object; an `anchor` that is no `Object3D`; `hitObjects` that is
  no array of `Object3D` — an object of another copy of three counts by its `isObject3D`, as the
  `origin` of a `ParticleEmitter` does; `sprites` that is no `FeatureSprites`, or one without a
  picker in the registry; `sprite` without `sprites`, or not an object; `label` no string; `order`
  no finite number; `enabled` or `draggable` no function.
- `registerOccluders()`: a stage that is no object; objects that are no array of `Object3D`.
- `pick()`, `pickAsync()` (rejects), `project()`, `stagePoint()`, `screenBounds()`: a point whose
  `x` or `y` is no finite number; a view whose `width` or `height` is no finite number of 0 or
  more. A view without an area picks nothing and projects nothing — the size a page has while it
  lays out.

The registry owns nothing it is handed: stages, anchors, hit objects, occluders, meshes and the
picker stay the caller's, and `dispose()` touches none of them. It holds a stage — with the
projection cache it keeps for it — only while a target or occluders of it are registered, and a
target `project()` placed only until a call of `project()` computes anew without it. `dispose()`
forgets every target and occluder, takes its listeners off and makes every later call answer
nothing: `register()` and `registerOccluders()` throw, `pick()`, `stagePoint()`, `screenBounds()`
and `get()` answer `undefined`, `pickAsync()` resolves `undefined` — also for a pick in flight
when it came —, the list calls answer empty arrays. A function `register()` gave back does nothing
after its first call and after `dispose()`.

`OnPickTargetsChanged` is emitted through eventize with the registry after every change of the set
of targets or occluders; every listener hears it, and the errors of listeners reach the caller of the
change afterwards. A registration — `register()`, `registerOccluders()` — a listener throws at is
taken back: the listeners hear that as a change of its own, the caller gets the error instead of a
function — several as an `AggregateError`, that of the registration first — and the id is free
again. A listener that took the target out itself, or disposed the registry, leaves nothing to take
back, and its error reaches the caller as it is. `unregister()` and the functions given back stay
done: the change is made, the errors come after it.

## 6. Allocations

`project()` on a cache hit runs every frame for DOM markers and allocates nothing
(`hot-path-allocations.picking.spec.ts`). The key is no string: a copy of the 32 matrix numbers, the
view size, a flag per target and the anchor positions, compared number by number. A miss raycasts
and allocates what three's raycaster allocates; it comes when something changed. A miss keeps as
many entries as it answers: where more targets come into view than at the last miss, it builds
entries for them anew. `pick()` runs per pointer event and may allocate.

## 7. Specs

Vitest (`src/picking/PickRegistry.spec.ts`), against real three cameras and meshes:

- ray: a hit box under the point; the nearest of two; an occluder in front hides a hit box, one
  behind does not; a tap on the visible mesh that is the anchor's parent picks the target;
- tolerance: a tap 20 px beside a small target hits it; 30 px beside it does not; the nearer of two;
  an anchor behind a wall is skipped for the next one; hidden occluders and `seeThrough` hide
  nothing; disabled targets are not picked; anchor behind the camera is not picked;
- `tolerancePx`; an orthographic and a perspective camera;
- director: top layer with targets, a frozen layer passed over, a masked layer letting the walk on,
  an unmasked one ending it;
- `project()`: positions, occluded and disabled left out, the cache (same array, no recompute) and
  each cause of a miss, `invalidate()`;
- `screenBounds()`, `stagePoint()` on a tilted camera, `focusOrder()`;
- every refusal of §5; `dispose()`; `OnPickTargetsChanged`.

`pickAsync()` with sprites draws, so it is proven in the browser:
`packages/twopoint5d-testing/test/picking.test.js` under WebGPU and WebGL 2 — a sprite under the
point picked via `'sprite'`; a hit box in front of the sprite wins; a sprite behind a wall is not
picked; a tap 20 px beside a small target hits it, the same tap beside a target behind a wall does
not.

## 8. The guide

A section "Pointing at things" in [`stages.md`](../stages.md), cross-linked with "Picking: which
sprite is under the pointer" in [`sprites.md`](../sprites.md); a catalog entry; a lookbook demo:
a room with small far objects and a wall, a toggle that shows the tolerance squares and the markers
`project()` places.

## 9. What the build left open

- Occluders that move are not seen until `invalidate()` (§4); a registry that compared the world
  matrices of every occluder each frame would cost a walk of the scene per call.
- An `enabled()` that calls back into the registry — a `pick()` or a `project()` — re-aims the ray
  the registry shares between its calls; the pick that asked it then tests the rest along that ray.
- A stage whose targets and occluders have all gone keeps its entry, and with it the stage as a key,
  until `dispose()`.
- A pick through a mask of a `StageDirector` does not ask the mask whether it shows the layer at the
  point (§3.4): a masked layer without a hit always lets the walk go on.
