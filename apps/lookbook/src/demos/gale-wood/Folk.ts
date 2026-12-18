import {
  Anchor,
  AnimatedFrames,
  AxisBillboardPlacement,
  defineSprite,
  Dissolve,
  FeatureSprites,
  type FeatureSpritesOf,
  Flash,
  Flip,
  FrameBasedAnimations,
  InstancePosition,
  PickRegistry,
  type PickScreenPoint,
  type PickStage,
  type PickViewSize,
  QuadBase,
  QuadSize,
  type SpriteOf,
  SpritePicker,
  type TextureAtlas,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
  type DataTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  type Scene,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {atlasFrame} from '~demos/utils/atlasFrame';
import {FolkSchedule, type FolkTree} from './folkSchedule';
import type {Growth} from './Undergrowth';

/**
 * A folk: upright on its ground point, turned to the camera, its frames out of the animsMap, mirrored
 * when it peeks out to the left, flashing and dissolving when found. Its light is baked into the
 * frames, so it is drawn unlit.
 */
const FolkSprite = defineSprite({
  base: QuadBase,
  features: [InstancePosition, AxisBillboardPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip, Flash, Dissolve],
});
type FolkHandle = SpriteOf<typeof FolkSprite>;

/** pixels of a frame per metre (`## gale-wood` in `assets-src/README.md`) */
const PIXELS_PER_METRE = 349;
/** the ground point of a frame, as shares of the untrimmed frame, y from the top */
const GROUND_POINT = [0.35, 0.96] as const;
/** the cover line of a frame: what lies left of it is behind the cover until the figure leans out */
const COVER_LINE = 0.5818;

/** the lean out: the first half of the ping-pong of `peek`, `peek-00` to `peek-07` */
const LEAN_OUT = 1.6;
/** a look, a blink in the pose of `peek-07`, and another look */
const BLINK = [0.45, 0.06, 0.12, 0.06, 0.55] as const;
const BLINK_LENGTH = BLINK.reduce((sum, seconds) => sum + seconds, 0);
/** back behind the cover: the ping-pong of `peek` on from `peek-06` to `peek-01` */
const LEAN_IN = 1.2;
const PEEK_LENGTH = LEAN_OUT + BLINK_LENGTH + LEAN_IN;

/** a found folk flashes for this long, then dissolves */
const FLASH = 0.15;
const DISSOLVE = 0.6;
const FLASH_COLOR = [1, 0.96, 0.84] as const;
/** cells of the dissolve noise across a folk: a quad is a unit across in the noise */
const DISSOLVE_CELLS = 6;
const DISSOLVE_EDGE_COLOR = [1, 0.8, 0.45] as const;

/** a folk stands this far behind the back of its trunk */
const BEHIND = 0.08;
/** the cover line lies this far inside the edge of the trunk: `hide-00` reaches 3 cm past the line */
const INSET = 0.04;
/** a camera nearer to the bark than this sees no trunk to hide behind: the folk stays where it was */
const NEAREST = 0.05;
/** the top of a folk standing upright (`peek-00`), in metres: the trunk must cover it up to here */
const BODY_TOP = 0.91;
/** the height of the head and the hand a peek shows (`peek-07`), in metres */
const HEAD = 0.7;
/** the head of `peek-07` in its untrimmed frame of 256 × 384, in pixels */
const HEAD_PIXEL = [195, 130] as const;
/** the head is out from `peek-04` on, 0.8 s into the lean out, until the same frame half way back (`LEAN_IN / 2` before the end) */
const HEAD_OUT = 0.8;
/** two sides that leave as much of a peek in sight, in metres: the folk leans towards the middle of the picture */
const AS_FREE = 0.03;

const ALPHA_TEST = 0.5;
const SEED = 1225;

/** The look of a folk now: hidden behind its trunk, leaning out, blinking, leaning back, or found. */
type Pose = 'hide' | 'out' | 'blink' | 'in' | 'found';

export interface FolkAssets {
  /** `folk.json` */
  atlas: TextureAtlas;
  /** `folk.webp` */
  texture: Texture;
}

/**
 * A trunk a folk hides behind: the outlines of its bark in bands from the ground up, each a convex
 * polygon as x, z pairs in order around it, the last band up to the top of the trunk.
 */
export interface FolkTrunk extends FolkTree {
  readonly bands: readonly {readonly bottom: number; readonly top: number; readonly corners: readonly number[]}[];
}

/** How a trunk covers a folk on one side, seen from the camera, as `Folk#cover()` writes it. */
interface Cover {
  /** the edge of the narrowest band up to the top of the folk, as the tangent of its angle off the view of the trunk */
  edge: number;
  /** the edge of the band at the height of the head */
  head: number;
  /** the depth of the back of the trunk along the view of it, in metres */
  back: number;
}

/** What the folk hide behind: the trunks of the trees near the camera, and a count that moves when they change. */
export interface FolkForest extends Growth {
  readonly trunks: readonly FolkTrunk[];
  readonly trunksVersion: number;
}

/**
 * The small blue folk of the wood. Each hides behind the trunk of a near tree and peeks out now and
 * then; a click on one that shows flashes it, dissolves it and counts it, and it turns up behind
 * another tree later ({@link FolkSchedule}).
 *
 * A folk stands behind its trunk as the camera sees it, wherever the camera goes: on the line from the
 * camera past the trunk's silhouette edge, just behind the trunk, its cover line inside that edge, so the
 * trunk covers it until it leans out. The trunks are twisted, knotted and flared, so the edge is that of
 * the narrowest outline of the bark up to the top of the folk: the trunk covers it at every height. It
 * leans out on the free side — where the bark at the height of its head stands out least past that
 * edge, so most of the peek is seen —, towards the middle of the picture where both are as free, and
 * mirrored when that is the left. The side is taken while it hides, and held through a peek.
 *
 * The folk are picked through a `PickRegistry` with a `SpritePicker`, pixel for pixel what the screen
 * shows; the trunks of the near trees are its occluders, as prisms of their outlines that are never
 * drawn — a model of a `FeatureMeshes` is no raycast target —, so a folk wholly behind a trunk is not
 * taken through it. A prism and not a cylinder: the silhouette of these trunks reaches up to twice as
 * far out as their mean radius on one side, and a cylinder would let a click through the bark beyond it.
 */
export class Folk {
  readonly schedule = new FolkSchedule<FolkTrunk>({seed: SEED, peekLength: PEEK_LENGTH});
  readonly #sprites: FeatureSpritesOf<typeof FolkSprite>;
  readonly #handles: FolkHandle[];
  readonly #anchors: Object3D[];
  readonly #poses: Pose[];
  /** 1 leans out to the right as drawn, -1 mirrored to the left */
  readonly #sides: number[];
  readonly #anims: FrameBasedAnimations;
  readonly #animsMap: DataTexture;
  readonly #ids: Record<'peek' | 'blink' | 'hide', number>;
  /** the size of a folk in metres, and its cover line right of its ground point */
  readonly #width: number;
  readonly #height: number;
  readonly #coverLine: number;
  readonly #stage: PickStage;
  readonly #picker: SpritePicker;
  readonly #picks: PickRegistry;
  /**
   * The prisms of the trunks. Never drawn: the group is in no scene, while the registry, which tests
   * only what is visible, sees them visible; it brings their matrices up to date itself.
   */
  readonly #proxies = new Group();
  /** both sides, so the winding of an outline does not matter to the ray */
  readonly #proxyLook = new MeshBasicNodeMaterial({side: DoubleSide});
  #trunksVersion = -1;
  #time = 0;
  readonly #covers: [Cover, Cover] = [
    {edge: 0, head: 0, back: 0},
    {edge: 0, head: 0, back: 0},
  ];
  readonly #camera = new Vector3();
  readonly #look = new Vector3();

  constructor(scene: Scene, {atlas, texture}: FolkAssets, renderer: WebGPURenderer, stage: PickStage) {
    const peek = Array.from({length: 8}, (_, i) => `peek-0${i}`);
    for (const name of [...peek, 'blink-00', 'blink-01', 'blink-02', 'blink-03', 'hide-00']) atlasFrame(atlas, 'Folk', name);
    this.#anims = new FrameBasedAnimations();
    this.#ids = {
      peek: this.#anims.add('peek', {duration: LEAN_OUT, playback: 'pingpong'}, atlas, peek),
      blink: this.#anims.add('blink', {durations: [...BLINK], playback: 'once'}, atlas, [
        'blink-00',
        'blink-01',
        'blink-02',
        'blink-03',
        'blink-00',
      ]),
      hide: this.#anims.add('hide', {duration: 0}, atlas, ['hide-00']),
    };
    this.#animsMap = this.#anims.bakeDataTexture({renderer});

    // every frame shares the untrimmed size of 256 × 384, which the quad stands for
    const {w, h} = (atlas.frame('peek-00')!.data as {sourceSize: {w: number; h: number}}).sourceSize;
    this.#width = w / PIXELS_PER_METRE;
    this.#height = h / PIXELS_PER_METRE;
    this.#coverLine = (COVER_LINE - GROUND_POINT[0]) * this.#width;

    const count = this.schedule.folk.length;
    this.#sprites = new FeatureSprites(FolkSprite, {
      capacity: count,
      textures: {colorMap: texture, animsMap: this.#animsMap},
      uniforms: {time: 0},
      alphaTest: ALPHA_TEST,
    });
    this.#sprites.setUniform('dissolveScale', DISSOLVE_CELLS);
    this.#sprites.setUniform('dissolveEdgeColor', ...DISSOLVE_EDGE_COLOR);
    this.#handles = Array.from({length: count}, () => {
      const sprite = this.#sprites.createSprite()!;
      sprite.setSize(this.#width, this.#height);
      sprite.setAnchor(GROUND_POINT[0], GROUND_POINT[1]);
      sprite.animId = this.#ids.hide;
      sprite.dissolve = 1;
      return sprite;
    });
    this.#anchors = Array.from({length: count}, () => new Object3D());
    this.#poses = Array.from({length: count}, () => 'hide');
    this.#sides = Array.from({length: count}, () => 1);
    scene.add(this.#sprites);

    this.#stage = stage;
    this.#picker = new SpritePicker(renderer);
    this.#picks = new PickRegistry({picker: this.#picker});
    for (const [index, anchor] of this.#anchors.entries()) {
      this.#picks.register({
        id: `folk-${index}`,
        label: 'a blue folk',
        stage,
        anchor,
        sprites: this.#sprites,
        sprite: this.#handles[index]!,
        enabled: () => {
          const folk = this.schedule.folk[index]!;
          // not one dissolved away, with its tree in a replant: its anchor would still take the tolerance
          return !folk.gone && folk.tree !== undefined && this.#handles[index]!.dissolve < 1;
        },
      });
    }
    this.#picks.registerOccluders(stage, [this.#proxies]);
  }

  /** how many folk were found */
  get found(): number {
    return this.schedule.found;
  }

  /**
   * Moves the folk on to `time`, in seconds, as seen through `camera`, behind the trunks of `forest`,
   * dissolved with their trees as the forest grows in and out. Called before every frame, after the
   * forest's update.
   */
  update(camera: Camera, time: number, forest: FolkForest): void {
    this.#time = time;
    if (forest.trunksVersion !== this.#trunksVersion) {
      this.#trunksVersion = forest.trunksVersion;
      this.#follow(forest.trunks);
    }
    const eye = camera.getWorldPosition(this.#camera);
    const look = camera.getWorldDirection(this.#look);
    look.y = 0;
    if (look.lengthSq() < 1e-8) look.set(0, 0, -1);
    look.normalize();
    this.schedule.update(time, forest.trunks, {x: eye.x, z: eye.z, dirX: look.x, dirZ: look.z});

    const pool = this.#sprites.spritePool!;
    for (const [index, folk] of this.schedule.folk.entries()) {
      const sprite = this.#handles[index]!;
      const tree = folk.tree;
      if (tree === undefined) {
        sprite.dissolve = 1;
        continue;
      }
      const pose = this.#poseOf(index, time);
      const [right, left] = this.#covers;
      if (!this.#cover(tree, eye, 1, right) || !this.#cover(tree, eye, -1, left)) continue;
      if (pose === 'hide') {
        // the side of the next peek: the one where the bark hides less of it, else towards the middle of the picture
        const depth = Math.max(right.back, left.back) + BEHIND;
        const hiddenRight = (right.head - right.edge) * depth;
        const hiddenLeft = (left.head - left.edge) * depth;
        const lateral = (tree.x - eye.x) * -look.z + (tree.z - eye.z) * look.x;
        const side = Math.abs(hiddenRight - hiddenLeft) < AS_FREE ? (lateral > 0 ? -1 : 1) : hiddenRight < hiddenLeft ? 1 : -1;
        if (side !== this.#sides[index]) {
          this.#sides[index] = side;
          sprite.flipX = side < 0 ? 1 : 0;
          pool.touchVO(sprite, 'flip');
        }
      }
      if (pose !== this.#poses[index]) {
        this.#poses[index] = pose;
        if (this.#play(sprite, pose, folk.peekAt)) pool.touchVO(sprite, 'anim');
      }
      const t = time - folk.peekAt;
      const headOut = (pose === 'out' || pose === 'blink' || pose === 'in') && t >= HEAD_OUT && t < PEEK_LENGTH - LEAN_IN / 2;
      this.#place(index, tree, eye, this.#sides[index]! > 0 ? right : left, headOut);

      let dissolve = 0;
      let flash = 0;
      if (folk.gone) {
        const since = time - folk.foundAt;
        dissolve = Math.min(1, Math.max(0, (since - FLASH) / DISSOLVE));
        // white for the flash, then fading as it dissolves, so it does not snap back to blue first
        flash = 1 - dissolve;
      }
      sprite.setFlash(...FLASH_COLOR, flash);
      sprite.dissolve = Math.max(dissolve, forest.dissolveAt(tree.x, tree.z));
    }
    this.#sprites.setUniform('time', time);
    this.#sprites.update();
  }

  /**
   * Picks at `point` of the view `view`, both in CSS pixels, through the camera of the stage, whatever
   * moves it. A folk that shows there is found: answers whether one was.
   */
  async pick(point: PickScreenPoint, view: PickViewSize): Promise<boolean> {
    const hit = await this.#picks.pickAsync(this.#stage, point, view);
    if (hit === undefined) return false;
    return this.schedule.find(Number(hit.target.id.slice('folk-'.length)), this.#time);
  }

  #poseOf(index: number, time: number): Pose {
    const folk = this.schedule.folk[index]!;
    if (folk.gone) return 'found';
    if (!this.schedule.isPeeking(index, time)) return 'hide';
    const t = time - folk.peekAt;
    if (t < LEAN_OUT) return 'out';
    return t < LEAN_OUT + BLINK_LENGTH ? 'blink' : 'in';
  }

  /** Starts the animation of `pose` on its time within the peek at `peekAt`; answers whether it changed it. */
  #play(sprite: FolkHandle, pose: Pose, peekAt: number): boolean {
    // a found folk goes on as it was while it dissolves
    if (pose === 'found') return false;
    const [anim, start] = (
      {
        hide: [this.#ids.hide, 0],
        out: [this.#ids.peek, peekAt],
        blink: [this.#ids.blink, peekAt + LEAN_OUT],
        // the ping-pong goes on from its turn at the end of the lean out, while the blink took its time
        in: [this.#ids.peek, peekAt + BLINK_LENGTH],
      } as const satisfies Record<Exclude<Pose, 'found'>, readonly [number, number]>
    )[pose];
    sprite.animId = anim;
    sprite.animOffset = -start;
    return true;
  }

  /**
   * Writes into `cover` how `tree` covers a folk on `side` (1 the right of the picture, -1 the left) for
   * the camera at `eye`; answers `false` for a camera at the bark, which sees no edge.
   */
  #cover(tree: FolkTrunk, eye: Vector3, side: number, cover: Cover): boolean {
    const dx = tree.x - eye.x;
    const dz = tree.z - eye.z;
    const distance = Math.hypot(dx, dz);
    // along the view of the trunk, and across it to the right of the picture
    const alongX = dx / distance;
    const alongZ = dz / distance;
    cover.edge = Number.POSITIVE_INFINITY;
    cover.head = 0;
    cover.back = 0;
    for (const {bottom, top, corners} of tree.bands) {
      if (bottom >= BODY_TOP) continue;
      let edge = Number.NEGATIVE_INFINITY;
      for (let k = 0; k < corners.length; k += 2) {
        const x = corners[k]! - eye.x;
        const z = corners[k + 1]! - eye.z;
        const along = x * alongX + z * alongZ;
        if (along < NEAREST) return false;
        edge = Math.max(edge, (side * (z * alongX - x * alongZ)) / along);
        cover.back = Math.max(cover.back, along);
      }
      cover.edge = Math.min(cover.edge, edge);
      if (bottom <= HEAD && HEAD < top) cover.head = edge;
    }
    return Number.isFinite(cover.edge);
  }

  /**
   * Stands the folk `index` behind `tree` as the camera at `eye` sees it: just behind the back of the
   * trunk, its cover line `INSET` inside the ray past the edge of `cover`, on its side.
   *
   * Its anchor marks where it is seen: at its feet while it hides, behind the trunk, and at its head
   * while that is out (`headOut`). So the registry's tolerance takes a click beside a peeking head —
   * a few pixels at a distance — while the trunk hides the anchor of a folk that hides.
   */
  #place(index: number, tree: FolkTrunk, eye: Vector3, {edge, back}: Cover, headOut: boolean): void {
    const side = this.#sides[index]!;
    const dx = tree.x - eye.x;
    const dz = tree.z - eye.z;
    const distance = Math.hypot(dx, dz);
    const alongX = dx / distance;
    const alongZ = dz / distance;
    const depth = back + BEHIND;
    const across = side * (edge * depth - INSET - this.#coverLine);
    // across the view of the trunk to the right of the picture is (-alongZ, alongX)
    const x = eye.x + alongX * depth - alongZ * across;
    const z = eye.z + alongZ * depth + alongX * across;
    this.#handles[index]!.setPosition(x, 0, z);
    if (!headOut) {
      this.#anchors[index]!.position.set(x, 0, z);
      return;
    }
    const [u, v] = HEAD_PIXEL;
    const out = side * (u / 256 - GROUND_POINT[0]) * this.#width;
    this.#anchors[index]!.position.set(x - alongZ * out, (GROUND_POINT[1] - v / 384) * this.#height, z + alongX * out);
  }

  /**
   * Moves the prisms onto `trunks`, one per band of each, after a hand-over or a planting. Every outline
   * has the same corners, so a prism once built serves every band after.
   */
  #follow(trunks: readonly FolkTrunk[]): void {
    const proxies = this.#proxies.children as Mesh[];
    let used = 0;
    for (const {bands} of trunks) {
      for (const {bottom, top, corners: outline} of bands) {
        const corners = outline.length / 2;
        let proxy = proxies[used];
        if (proxy === undefined) {
          proxy = new Mesh(prismOf(corners), this.#proxyLook);
          this.#proxies.add(proxy);
        }
        used++;
        const position = proxy.geometry.getAttribute('position') as BufferAttribute;
        for (let k = 0; k < corners; k++) {
          position.setXYZ(k, outline[2 * k]!, bottom, outline[2 * k + 1]!);
          position.setXYZ(k + corners, outline[2 * k]!, top, outline[2 * k + 1]!);
        }
        proxy.geometry.computeBoundingSphere();
        proxy.geometry.computeBoundingBox();
        proxy.visible = true;
      }
    }
    for (let index = used; index < proxies.length; index++) proxies[index]!.visible = false;
  }

  /** Releases what the folk built; the atlas and its texture stay the caller's. */
  dispose(): void {
    this.#picks.dispose();
    this.#picker.dispose();
    this.#sprites.removeFromParent();
    this.#sprites.dispose();
    this.#animsMap.dispose();
    for (const proxy of this.#proxies.children as Mesh[]) proxy.geometry.dispose();
    this.#proxyLook.dispose();
  }
}

/**
 * An upright prism of `corners` corners round its sides and a lid, its corners written later: the
 * bottom ring first, then the top ring. No floor: the camera stays above the ground, and the band
 * below fills the space under a lid.
 */
function prismOf(corners: number): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners * 2 * 3), 3));
  const index: number[] = [];
  for (let k = 0; k < corners; k++) {
    const next = (k + 1) % corners;
    index.push(k, next, next + corners, k, next + corners, k + corners);
  }
  // the outline is convex, so a fan closes the lid
  for (let k = 1; k < corners - 1; k++) index.push(corners, corners + k, corners + k + 1);
  geometry.setIndex(index);
  return geometry;
}
