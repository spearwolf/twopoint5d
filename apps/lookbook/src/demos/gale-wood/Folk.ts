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
  type GroundShadowMap,
  groundShade,
  InstancePosition,
  LightPatches,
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
  type Node,
  Object3D,
  type Scene,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {dFdx, dFdy, float, length, log2, max, positionView, uniform} from 'three/tsl';
import {atlasFrame} from '~demos/utils/atlasFrame';
import {PATCHES_DRIFT, PATCHES_SCALE, PATCHES_SHADE, SHADOW_DARKNESS} from './Forest';
import {FolkSchedule, type FolkTree} from './folkSchedule';

/**
 * The kind of a folk under the shadows of `shadows`: upright on its ground point, turned to the camera,
 * its frames out of the animsMap, mirrored when it peeks out to the left, flashing and dissolving when
 * found. Its light is baked into the frames, so it is drawn unlit — but darkened by the shadow at its foot
 * and under the patches of light, as the grass around it is, so that it does not stand bright on a dark
 * floor.
 */
function folkSpriteOf(shadows: GroundShadowMap) {
  return defineSprite({
    base: QuadBase,
    features: [
      InstancePosition,
      AxisBillboardPlacement,
      QuadSize,
      Anchor,
      AnimatedFrames,
      TextureColor,
      Flip,
      Flash,
      Dissolve,
      groundShade(shadows),
      LightPatches,
    ],
  });
}
type FolkSprite = ReturnType<typeof folkSpriteOf>;
type FolkHandle = SpriteOf<FolkSprite>;

/** pixels of a frame per metre (`## gale-wood` in `assets-src/README.md`) */
const PIXELS_PER_METRE = 349;
/** the ground point of a frame, as shares of the untrimmed frame, y from the top */
const GROUND_POINT = [0.35, 0.96] as const;
/** the cover line of a frame: what lies left of it is behind the cover until the figure leans out */
const COVER_LINE = 0.5818;
/** the left edge of the body in the widest frame behind the cover line (`hide-00`), as a share of the frame */
const BODY_LEFT = 0.098;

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

/** a folk of scale 1 stands this far behind the back of its trunk */
const BEHIND = 0.08;
/** the cover line lies this far inside the edge of the trunk, at scale 1: `hide-00` reaches 3 cm past the line */
const INSET = 0.04;
/** a camera nearer to the bark than this sees no trunk to hide behind: the folk stays where it was */
const NEAREST = 0.05;
/** the top of a folk of scale 1 standing upright (`peek-00`), in metres: the trunk must cover it up to here */
const BODY_TOP = 0.91;
/** the height of the head and the hand a peek shows (`peek-07`), at scale 1, in metres */
const HEAD = 0.7;
/** the head of `peek-07` in its untrimmed frame of 256 × 384, in pixels */
const HEAD_PIXEL = [195, 130] as const;
/** the head is out from `peek-04` on, 0.8 s into the lean out, until the same frame half way back (`LEAN_IN / 2` before the end) */
const HEAD_OUT = 0.8;
/** two sides that leave as much of a peek in sight, in metres at scale 1: the folk leans towards the middle of the picture */
const AS_FREE = 0.03;

/** out of cover, a folk stands this far from its trunk towards the camera, clear of the lowest branches */
const OPEN_OUT = 3.5;
/** out of cover, the folk stand at the trees within this many metres of the point the map looks at */
const OPEN_REACH = 24;
/** the trees out of cover are gathered anew when that point moved this far */
const OPEN_REGATHER = 4;
/**
 * Out of cover a folk is drawn at twice its size: seen from the map, 60 m up and from above, a folk of its
 * own size is a speck of a few pixels; this one marks where it stands rather than standing among the trees.
 */
const OPEN_GROWTH = 2;

const ALPHA_TEST = 0.5;
/** how much the alpha test eases for each mip level a frame is drawn smaller by */
const ALPHA_TEST_EASE = 0.25;
const SEED = 1225;

/**
 * The look of a folk now: hidden behind its trunk, leaning out, blinking, leaning back, or found; out of
 * cover standing, or blinking where it would peek.
 */
type Pose = 'hide' | 'out' | 'blink' | 'in' | 'found' | 'stand' | 'wink';

export interface FolkOptions {
  /** the size of the folk against the size their frames are painted for; 1 by default */
  scale?: number;
  /** the shadows of the trees, which darken a folk at its foot */
  shadows: GroundShadowMap;
  /** the direction the wind blows on the ground, `(x, z)` */
  windDirection: readonly [number, number];
}

export interface FolkAssets {
  /** `folk.json` */
  atlas: TextureAtlas;
  /** `folk.webp` */
  texture: Texture;
}

/** A tree a folk stands at, and how far it is dissolved now: a folk dissolves with its tree, and is gone once the tree is freed (1). */
export interface FolkPlace extends FolkTree {
  readonly dissolve: number;
}

/**
 * A trunk a folk hides behind: the outlines of its bark in bands from the ground up, each a convex
 * polygon as x, z pairs in order around it, the last band up to the top of the trunk.
 */
export interface FolkTrunk extends FolkPlace {
  readonly bands: readonly {readonly bottom: number; readonly top: number; readonly corners: readonly number[]}[];
  /** whether the bark fills the outlines, so that nothing behind shows through a gap they cover */
  readonly solid: boolean;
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

/**
 * What the folk hide behind: the trunks of the trees near the camera, and a count that moves when they
 * change; and the trees around a point, which the folk stand at out of cover.
 */
export interface FolkForest {
  readonly trunks: readonly FolkTrunk[];
  readonly trunksVersion: number;
  /** the trees whose foot lies within `radius` of `(x, z)` */
  treesWithin(x: number, z: number, radius: number): readonly FolkPlace[];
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
 * mirrored when that is the left. The side is taken while it hides, and held through a peek. A folk
 * hides only behind a solid trunk wide enough, at its narrowest, to hide its body behind the cover line.
 *
 * Seen from the map above, no trunk hides anything: with {@link open} set to the point the map looks at,
 * the folk leave cover and stand in the open beside the trees around that point, on the side of the
 * camera, clear of the crowns, and blink where they would peek. Back on the ground they hide again.
 *
 * The folk are picked through a `PickRegistry` with a `SpritePicker`, pixel for pixel what the screen
 * shows; the trunks of the near trees are its occluders, as prisms of their outlines that are never
 * drawn — a model of the trees' `ImpostorField` is no raycast target —, so a folk wholly behind a trunk
 * is not taken through it. A prism and not a cylinder: the silhouette of these trunks reaches up to
 * twice as far out as their mean radius on one side, and a cylinder would let a click through the bark
 * beyond it.
 */
export class Folk {
  readonly schedule = new FolkSchedule<FolkPlace>({seed: SEED, peekLength: PEEK_LENGTH});
  /** the point the map looks at, where the folk stand out of cover; none while they hide */
  open: {readonly x: number; readonly z: number} | undefined;
  readonly #sprites: FeatureSpritesOf<FolkSprite>;
  readonly #handles: FolkHandle[];
  readonly #anchors: Object3D[];
  readonly #poses: Pose[];
  /** 1 leans out to the right as drawn, -1 mirrored to the left */
  readonly #sides: number[];
  readonly #anims: FrameBasedAnimations;
  readonly #animsMap: DataTexture;
  readonly #ids: Record<'peek' | 'blink' | 'hide' | 'stand', number>;
  /** the direction the wind blows on the ground, `(x, z)`, handed to the sprites each frame */
  readonly #windDirection: readonly [number, number];
  /** the size of a folk in metres, and its cover line right of its ground point */
  readonly #width: number;
  readonly #height: number;
  readonly #coverLine: number;
  /** the measures of the cover at the scale of the folk, in metres */
  readonly #behind: number;
  readonly #inset: number;
  readonly #bodyTop: number;
  readonly #head: number;
  readonly #asFree: number;
  /** how wide a trunk must be, at its narrowest up to the top of the folk, to hide the body behind the cover line */
  readonly #coverWidth: number;
  /** the near trunks wide enough to hide a folk, and each near trunk by where it stands */
  #hideouts: FolkTrunk[] = [];
  readonly #trunkAt = new Map<string, FolkTrunk>();
  /** the trees out of cover, around the point they were gathered at, under the trunks of the version they were gathered at */
  #openTrees: readonly FolkPlace[] = [];
  readonly #gatheredAt = {x: Number.NaN, z: Number.NaN};
  #gatheredVersion = -1;
  /** how much larger than their size the folk are drawn now: 1 in cover, `OPEN_GROWTH` out of it */
  #growth = 1;
  /** 1 while the alpha test eases with the mip level, out of cover; 0 in cover, where it stays 0.5 */
  readonly #easeAlpha = uniform(0);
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

  constructor(
    scene: Scene,
    {atlas, texture}: FolkAssets,
    renderer: WebGPURenderer,
    stage: PickStage,
    {scale = 1, shadows, windDirection}: FolkOptions,
  ) {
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
      stand: this.#anims.add('stand', {duration: 0}, atlas, ['peek-07']),
    };
    this.#windDirection = windDirection;
    this.#animsMap = this.#anims.bakeDataTexture({renderer});

    // every frame shares the untrimmed size of 256 × 384, which the quad stands for
    const {w, h} = (atlas.frame('peek-00')!.data as {sourceSize: {w: number; h: number}}).sourceSize;
    this.#width = (w / PIXELS_PER_METRE) * scale;
    this.#height = (h / PIXELS_PER_METRE) * scale;
    this.#coverLine = (COVER_LINE - GROUND_POINT[0]) * this.#width;
    this.#behind = BEHIND * scale;
    this.#inset = INSET * scale;
    this.#bodyTop = BODY_TOP * scale;
    this.#head = HEAD * scale;
    this.#asFree = AS_FREE * scale;
    this.#coverWidth = (COVER_LINE - BODY_LEFT) * this.#width + this.#inset;

    const count = this.schedule.folk.length;
    this.#sprites = new FeatureSprites(folkSpriteOf(shadows), {
      capacity: count,
      textures: {colorMap: texture, animsMap: this.#animsMap},
      uniforms: {time: 0},
      alphaTestNode: alphaTestOf(PIXELS_PER_METRE / (scale * OPEN_GROWTH), this.#easeAlpha),
    });
    this.#sprites.setUniform('dissolveScale', DISSOLVE_CELLS);
    this.#sprites.setUniform('dissolveEdgeColor', ...DISSOLVE_EDGE_COLOR);
    this.#sprites.setUniform('groundShadeDarkness', SHADOW_DARKNESS);
    this.#sprites.setUniform('lightPatchesShade', PATCHES_SHADE);
    this.#sprites.setUniform('lightPatchesScale', PATCHES_SCALE);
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
   * dissolved with their trees as the forest grows in and out, under the patches of light, which stand
   * still while `still`. Called before every frame, after the trunks were gathered.
   */
  update(camera: Camera, time: number, forest: FolkForest, still: boolean): void {
    this.#time = time;
    if (forest.trunksVersion !== this.#trunksVersion) {
      this.#trunksVersion = forest.trunksVersion;
      this.#follow(forest.trunks);
      this.#trunkAt.clear();
      for (const trunk of forest.trunks) this.#trunkAt.set(placeKey(trunk), trunk);
      // a trunk without bark low enough to outline has no bands, and would be the widest of all to narrowest()
      this.#hideouts = forest.trunks.filter(
        (trunk) => trunk.solid && trunk.bands.length > 0 && narrowest(trunk, this.#bodyTop) >= this.#coverWidth,
      );
    }
    const eye = camera.getWorldPosition(this.#camera);
    const look = camera.getWorldDirection(this.#look);
    look.y = 0;
    if (look.lengthSq() < 1e-8) look.set(0, 0, -1);
    look.normalize();
    const open = this.open;
    if (open === undefined) {
      this.schedule.update(time, this.#hideouts, {x: eye.x, z: eye.z, dirX: look.x, dirZ: look.z});
    } else {
      this.#gather(open, forest);
      // no direction: from above every tree around the point is as much in view, so none is passed over
      this.schedule.update(time, this.#openTrees, {x: open.x, z: open.z, dirX: 0, dirZ: 0});
    }

    const pool = this.#sprites.spritePool!;
    const growth = open === undefined ? 1 : OPEN_GROWTH;
    if (growth !== this.#growth) {
      this.#growth = growth;
      this.#easeAlpha.value = open === undefined ? 0 : 1;
      for (const sprite of this.#handles) {
        sprite.setSize(this.#width * growth, this.#height * growth);
        pool.touchVO(sprite, 'quadSize');
      }
    }
    for (const [index, folk] of this.schedule.folk.entries()) {
      const sprite = this.#handles[index]!;
      const tree = folk.tree;
      if (tree === undefined) {
        sprite.dissolve = 1;
        continue;
      }
      const pose = this.#poseOf(index, time);
      // a found folk flashes and dissolves where it was found, in cover or out of it, whatever mode the
      // camera goes into meanwhile: it is placed only while it is not gone
      if (!folk.gone && open !== undefined) {
        this.#placeOpen(index, tree, eye);
      } else if (!folk.gone) {
        const trunk = this.#trunkAt.get(placeKey(tree));
        if (trunk === undefined) {
          sprite.dissolve = 1;
          continue;
        }
        const [right, left] = this.#covers;
        if (!this.#cover(trunk, eye, 1, right) || !this.#cover(trunk, eye, -1, left)) continue;
        if (pose === 'hide') {
          // the side of the next peek: the one where the bark hides less of it, else towards the middle of the picture
          const depth = Math.max(right.back, left.back) + this.#behind;
          const hiddenRight = (right.head - right.edge) * depth;
          const hiddenLeft = (left.head - left.edge) * depth;
          const lateral = (trunk.x - eye.x) * -look.z + (trunk.z - eye.z) * look.x;
          const side =
            Math.abs(hiddenRight - hiddenLeft) < this.#asFree ? (lateral > 0 ? -1 : 1) : hiddenRight < hiddenLeft ? 1 : -1;
          if (side !== this.#sides[index]) {
            this.#sides[index] = side;
            sprite.flipX = side < 0 ? 1 : 0;
            pool.touchVO(sprite, 'flip');
          }
        }
        const t = time - folk.peekAt;
        const headOut = (pose === 'out' || pose === 'blink' || pose === 'in') && t >= HEAD_OUT && t < PEEK_LENGTH - LEAN_IN / 2;
        this.#place(index, trunk, eye, this.#sides[index]! > 0 ? right : left, headOut);
      }
      if (pose !== this.#poses[index]) {
        this.#poses[index] = pose;
        if (this.#play(sprite, pose, folk.peekAt)) pool.touchVO(sprite, 'anim');
      }

      let dissolve = 0;
      let flash = 0;
      if (folk.gone) {
        const since = time - folk.foundAt;
        dissolve = Math.min(1, Math.max(0, (since - FLASH) / DISSOLVE));
        // white for the flash, then fading as it dissolves, so it does not snap back to blue first
        flash = 1 - dissolve;
      }
      sprite.setFlash(...FLASH_COLOR, flash);
      sprite.dissolve = Math.max(dissolve, tree.dissolve);
    }
    this.#sprites.setUniform('time', time);
    this.#sprites.setUniform('windDirection', ...this.#windDirection);
    this.#sprites.setUniform('lightPatchesSpeed', still ? 0 : PATCHES_DRIFT);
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
    if (this.open !== undefined) return this.schedule.isPeeking(index, time) ? 'wink' : 'stand';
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
        stand: [this.#ids.stand, 0],
        wink: [this.#ids.blink, peekAt],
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
      if (bottom >= this.#bodyTop) continue;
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
      if (bottom <= this.#head && this.#head < top) cover.head = edge;
    }
    return Number.isFinite(cover.edge);
  }

  /**
   * Stands the folk `index` behind `tree` as the camera at `eye` sees it: just behind the back of the
   * trunk, its cover line the inset inside the ray past the edge of `cover`, on its side.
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
    const depth = back + this.#behind;
    const across = side * (edge * depth - this.#inset - this.#coverLine);
    // across the view of the trunk to the right of the picture is (-alongZ, alongX)
    const x = eye.x + alongX * depth - alongZ * across;
    const z = eye.z + alongZ * depth + alongX * across;
    this.#handles[index]!.setPosition(x, 0, z);
    this.#anchor(index, x, z, alongX, alongZ, headOut);
  }

  /**
   * Stands the folk `index` out of cover beside `tree`: `OPEN_OUT` from its trunk towards the camera at
   * `eye`, in the open where the crown of its tree does not hide it from above, its anchor at its head.
   */
  #placeOpen(index: number, tree: FolkTree, eye: Vector3): void {
    const dx = eye.x - tree.x;
    const dz = eye.z - tree.z;
    const distance = Math.hypot(dx, dz) || 1;
    const x = tree.x + (dx / distance) * OPEN_OUT;
    const z = tree.z + (dz / distance) * OPEN_OUT;
    this.#handles[index]!.setPosition(x, 0, z);
    const away = Math.hypot(x - eye.x, z - eye.z) || 1;
    this.#anchor(index, x, z, (x - eye.x) / away, (z - eye.z) / away, true);
  }

  /** The anchor of the folk `index` standing at `(x, z)`, seen along `(alongX, alongZ)`: at its feet, or at its head when that shows. */
  #anchor(index: number, x: number, z: number, alongX: number, alongZ: number, headOut: boolean): void {
    if (!headOut) {
      this.#anchors[index]!.position.set(x, 0, z);
      return;
    }
    const [u, v] = HEAD_PIXEL;
    const out = this.#sides[index]! * (u / 256 - GROUND_POINT[0]) * this.#width * this.#growth;
    this.#anchors[index]!.position.set(
      x - alongZ * out,
      (GROUND_POINT[1] - v / 384) * this.#height * this.#growth,
      z + alongX * out,
    );
  }

  /** Gathers the trees within `OPEN_REACH` of `open` out of `forest`, anew when the point moved or the trunks changed. */
  #gather(open: {readonly x: number; readonly z: number}, forest: FolkForest): void {
    const at = this.#gatheredAt;
    if (forest.trunksVersion === this.#gatheredVersion && Math.hypot(open.x - at.x, open.z - at.z) < OPEN_REGATHER) return;
    this.#gatheredVersion = forest.trunksVersion;
    at.x = open.x;
    at.z = open.z;
    this.#openTrees = forest.treesWithin(open.x, open.z, OPEN_REACH);
  }

  /**
   * Moves the prisms onto `trunks`, one per band of each, after the trunks were gathered anew. Every
   * outline has the same corners, so a prism once built serves every band after.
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

/** where a tree stands, as a key */
const placeKey = ({x, z}: FolkTree): string => `${x},${z}`;

/** The narrowest width of the outlines of `trunk` from the ground up to `top`, across any direction, in metres. */
function narrowest(trunk: FolkTrunk, top: number): number {
  let least = Number.POSITIVE_INFINITY;
  for (const {bottom, corners} of trunk.bands) {
    if (bottom >= top) continue;
    // a convex outline is narrowest across one of its edges: the farthest corner from the line of each edge
    for (let k = 0; k < corners.length; k += 2) {
      const next = (k + 2) % corners.length;
      const ex = corners[next]! - corners[k]!;
      const ez = corners[next + 1]! - corners[k + 1]!;
      const length = Math.hypot(ex, ez);
      if (length === 0) continue;
      let farthest = 0;
      for (let m = 0; m < corners.length; m += 2) {
        const off = Math.abs((corners[m]! - corners[k]!) * ez - (corners[m + 1]! - corners[k + 1]!) * ex) / length;
        farthest = Math.max(farthest, off);
      }
      least = Math.min(least, farthest);
    }
  }
  return least;
}

/**
 * The alpha test of the folk, eased out of cover where a frame is drawn small: the mipmaps average a thin
 * limb into the ground, and a fixed test would cut a folk seen from the map down to a speck. With `ease`
 * at 1 the test falls by a quarter for each mip level the frame is minified by, taken from how many texels
 * of a frame of `texelsPerMetre` (the size it is drawn at out of cover) one pixel covers. With `ease` at 0
 * — in cover — it stays 0.5: a lower test would let the soft edge of a hidden folk show past the bark,
 * and be picked there, since the picker copies the test.
 */
function alphaTestOf(texelsPerMetre: number, ease: Node<'float'>) {
  const texelsPerPixel = max(length(dFdx(positionView)), length(dFdy(positionView))).mul(texelsPerMetre);
  const level = log2(max(texelsPerPixel, 1));
  return float(ALPHA_TEST).div(level.mul(ALPHA_TEST_EASE).mul(ease).add(1));
}
