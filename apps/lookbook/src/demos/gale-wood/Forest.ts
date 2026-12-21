import {
  Dissolve,
  FieldSquares,
  GroundShadowMap,
  ImpostorField,
  type ImpostorSheet,
  impostorLight,
  LightPatches,
  lightPatchesAt,
  Map2D,
  Map2DTileRenderer,
  type PlantingBudget,
  RectangularVisibilityArea,
  type Scatter,
  type WindValues,
  wave,
} from '@spearwolf/twopoint5d';
import {
  cameraWorldMatrix,
  color,
  cos,
  equirectUV,
  float,
  fog,
  mix,
  mul,
  normalize,
  normalWorld,
  positionLocal,
  positionView,
  positionWorld,
  rangeFogFactor,
  sin,
  smoothstep,
  texture,
  uniform,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
import {
  BackSide,
  type BufferGeometry,
  type Camera,
  Color,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  type Scene,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {TREE_NAMES, TREE_SQUARE, treeScatter} from './places';
import {woodShade} from './woodShade';

/** the height of `fir_spire`, the tallest of the four trees, in metres (`## gale-wood` in `assets-src/README.md`); a storm's amplitude, 1.4 m, stays under the 1.5 m a tree may give */
const FIR_HEIGHT = 11.7;

/** the height of each tree in metres (`## gale-wood` in `assets-src/README.md`): where its sway is full */
export const TREE_HEIGHTS: Readonly<Record<(typeof TREE_NAMES)[number], number>> = {
  tree_corkscrew: 8.7,
  tree_lantern: 5.8,
  tree_knot: 7.8,
  fir_spire: FIR_HEIGHT,
};

/**
 * A replant of every layer: each object dissolves out over half of `seconds`, after a wait of up to the
 * other half by its distance from the camera, the whole wait from `reach` metres on.
 */
export const REPLANT = {seconds: 0.8, reach: 160} as const;
/** the seconds a new tree, tuft, flower or lantern dissolves in over */
export const GROW_IN = 1.5;

/** the most trees drawn as models at a time */
const NEAR_LIMIT = 120;
/** a texel of a sheet may cover this many device pixels before the model takes over */
const TEXEL_ZOOM = 1.5;

/** the trees stand out to about 750 m around the camera, in squares of `TREE_SQUARE` */
const TREE_AREA = 1500;

/** the blue haze of the far hills on the horizon row of `sky.webp`, on average: the colour behind the sky */
export const HAZE = new Color('#475577');

/** the haze begins this far from the camera and hides all from there, in metres of depth */
const HAZE_NEAR = 80;
const HAZE_FAR = 700;
/** the foot of the far hills in `sky.webp`, 1.5° under the horizon, as the height of a unit direction */
const HILLS_FOOT = -0.026;
/** the haze under the foot of the far hills turns to `HAZE` over this much of the height of a unit direction, about 1° */
const HILLS_FADE = 0.018;

/** metres of forest floor per tile of `ground.webp` */
const GROUND_TILE = 6;

/** cells of the dissolve noise per metre of a model; a sprite takes as many across its quad, which is two radii wide */
const NOISE_PER_METRE = 1.2;

/**
 * how far the shadow of a tree darkens what lies in it — the floor, a tuft, a flower, a lantern, a folk —:
 * 0 leaves the colour alone, 1 takes it to black in the deepest shadow
 */
export const SHADOW_DARKNESS = 0.45;

/**
 * the drift of the patches of light along the wind, in metres a second: the default of `LightPatches`, 0
 * under reduced motion. The drift is this times `time`, so a change moves every patch in one jump
 */
export const PATCHES_DRIFT = LightPatches.uniforms!['lightPatchesSpeed'] as number;
/**
 * the light inside a patch, as a share of the light beside it: as deep as the shadow of a tree, so that a
 * patch reads on the floor, the grass and the crowns without standing out from the shadows as a stain
 */
export const PATCHES_SHADE = 1 - SHADOW_DARKNESS;
/** about the size of one patch of light, in metres: a patch spans a few crowns, a cloud's shadow rather than a leaf's */
export const PATCHES_SCALE = 40;

/**
 * the sway of a tree, its top by the full amplitude along the wind, its dissolve and the patches of light
 * drifting over it, on the impostor and on the model alike
 */
const TREE_FEATURES = [wave({weight: 'height', axis: 'wind'}), Dissolve, LightPatches] as const;

type TreeField = ImpostorField<typeof TREE_FEATURES>;

export interface ForestOptions {
  /** the nodes of `trees.glb`, in the order of `TREE_NAMES` */
  readonly trees: readonly Object3D[];
  /** the impostor sheet of each tree, baked by the page, in the same order; they stay the page's */
  readonly sheets: readonly ImpostorSheet[];
  readonly ground: Texture;
  readonly sky: Texture;
  /** the milliseconds of a frame the trees are planted in, shared with the undergrowth */
  readonly budget: PlantingBudget;
  /** the seed of the first planting */
  readonly seed: number;
  /** the direction the wind blows on the ground, `(x, z)` */
  readonly windDirection: readonly [number, number];
}

/**
 * The forest of the wood: the trees as an `ImpostorField` — each species an impostor far off and its
 * model near the camera, the same sway and dissolve on both — planted endlessly around the camera
 * through a `Map2D` of `FieldSquares` under the page's `PlantingBudget`, growing in by dissolving;
 * and the forest floor, the sky and the haze. Everything is lit by `woodShade` and swayed by one wind.
 */
export class Forest {
  /** the trees, for what reads them: the trunks of the folk, the count of the models */
  readonly field: TreeField;
  /**
   * the shadows of the trees on the ground, which the floor reads and every low thing through
   * `groundShade()`: the grass, the flowers, the lanterns and the folk
   */
  readonly shadows = new GroundShadowMap({mapSize: 2048, nearHalf: 32, middleHalf: 192, farHalf: 1024, endless: true});
  /** the direction towards the sun, for every model lit by `woodShade` */
  readonly #sun = uniform(new Vector3(0, 1, 0));
  readonly #scene: Scene;
  readonly #group = new Group();
  readonly #squares: FieldSquares<TreeField>;
  readonly #tiles: Map2DTileRenderer;
  readonly #map = new Map2D();
  readonly #sky: Mesh;
  /** the forest floor, under the camera wherever it goes: its texture, shadows and patches read the world position */
  readonly #floor: Mesh;
  /** the turn of the sky dome about +Y, which the haze takes to read the sky where the dome shows it */
  readonly #skyTurn = uniform(0);
  readonly #materials: Material[] = [];
  readonly #geometries: BufferGeometry[] = [];
  #scatter: Scatter;
  #towardsSun = new Vector3(0, 1, 0);
  #count = 0;
  readonly #windDirection: readonly [number, number];

  constructor(scene: Scene, {trees, sheets, ground, sky, budget, seed, windDirection}: ForestOptions) {
    this.#scene = scene;
    this.#windDirection = windDirection;
    scene.add(this.#group);

    // --- the trees -----------------------------------------------------------------------------------
    this.field = new ImpostorField({
      features: TREE_FEATURES,
      spriteFeatures: [impostorLight({shade: woodShade})],
      chunkSize: TREE_SQUARE,
      nearLimit: NEAR_LIMIT,
      texelZoom: TEXEL_ZOOM,
    });
    TREE_NAMES.forEach((name, i) => {
      const node = trees[i]!;
      const sheet = sheets[i]!;
      // one lit material per part, in the order the model takes its parts in
      const lit: Material[] = [];
      node.traverseVisible((part) => {
        if (!(part instanceof Mesh)) return;
        const source = part.material as Material & {map: Texture};
        lit.push(this.#lit(source, source.map));
      });
      const species = this.field.addSpecies(name, {sheet, parts: node, materials: lit});
      // the top of each tree sways by the full amplitude of the wind and no part of it farther
      species.setUniform('waveHeight', TREE_HEIGHTS[name]);
      // the quad of a sprite is a unit across and covers two radii of the tree: the same grain as on the model
      species.setUniform('dissolveScale', NOISE_PER_METRE * 2 * sheet.radius, {form: 'sprite'});
      species.setUniform('dissolveScale', NOISE_PER_METRE, {form: 'model'});
    });
    this.field.setUniform('lightPatchesShade', PATCHES_SHADE);
    this.field.setUniform('lightPatchesScale', PATCHES_SCALE);
    this.#group.add(this.field);
    this.shadows.add(this.field);

    this.#scatter = treeScatter(seed);
    this.#squares = new FieldSquares(
      this.field,
      {scatter: this.#scatter},
      {budget, growIn: GROW_IN, init: () => this.#count++, onFree: () => this.#count--},
    );
    this.#tiles = new Map2DTileRenderer(this.#squares);
    this.#map.tileWidth = this.#map.tileHeight = TREE_SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(TREE_AREA, TREE_AREA);
    this.#map.addTileRenderer(this.#tiles);

    // --- the world: ground, sky, haze ---------------------------------------------------------------
    ground.colorSpace = SRGBColorSpace;
    ground.wrapS = ground.wrapT = RepeatWrapping;
    ground.anisotropy = 16;
    const floor = this.#own(new MeshBasicNodeMaterial());
    const earth = texture(ground, mul(positionWorld.xz, 1 / GROUND_TILE)).rgb as unknown as Node<'vec3'>;
    // lit as a model is, under the same patches as the trees, and darkened in their shadows as the grass on it is
    const shaded = woodShade(earth, vec3(0, 1, 0) as unknown as Node<'vec3'>, this.#sun);
    const patches = lightPatchesAt(positionWorld as unknown as Node<'vec3'>, this.field.species(TREE_NAMES[0]).uniforms!);
    const sunlit = this.shadows.shadeAt(positionWorld.xz).mul(SHADOW_DARKNESS).oneMinus();
    floor.colorNode = vec4(mul(mul(shaded, patches), sunlit), 1);
    this.#floor = new Mesh(this.#ownGeometry(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2)), floor);

    sky.colorSpace = SRGBColorSpace;
    const dome = this.#own(new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false}));
    // the top mip level: the sky is magnified on any screen, and the level of the derivatives would pick the
    // smallest one along the seam where the longitude of equirectUV() wraps round, a line down the sky
    dome.colorNode = texture(sky, equirectUV(normalize(positionLocal))).level(float(0));
    this.#sky = new Mesh(this.#ownGeometry(new SphereGeometry(1500, 64, 32)), dome);
    this.#sky.renderOrder = -1;

    this.#group.add(this.#floor, this.#sky);
    // The haze is the sky behind what it hides, read in the direction from the camera: the floor beyond the
    // wood fades into the far hills painted just under the horizon, the crowns against the sky into the
    // sky, with no band of a haze of another colour between the end of the floor and the painted horizon.
    // Under the foot of the hills the painting ends, and what an eye above the crowns sees of the far
    // floor lies there: it fades into the even blue of the haze over `HILLS_FADE`, where the row of the
    // foot alone would stretch the hills and the gaps between them into dark and pale streaks. The
    // direction is turned into the space of the dome.
    const view = normalize(cameraWorldMatrix.mul(vec4(positionView, 0)).xyz);
    const towards = normalize(vec3(view.x, view.y.max(HILLS_FOOT), view.z));
    const underHills = smoothstep(0, 1, view.y.sub(HILLS_FOOT).div(-HILLS_FADE));
    const cosTurn = cos(this.#skyTurn);
    const sinTurn = sin(this.#skyTurn);
    const inDome = vec3(
      towards.x.mul(cosTurn).add(towards.z.mul(sinTurn)),
      towards.y,
      towards.z.mul(cosTurn).sub(towards.x.mul(sinTurn)),
    );
    const skyBehind = mix(texture(sky, equirectUV(inDome)).level(float(0)).rgb, color(HAZE), underHills);
    // three's typings know no fogNode on a scene, which the WebGPU renderer draws with in place of scene.fog
    (scene as Scene & {fogNode: Node | null}).fogNode = fog(skyBehind, rangeFogFactor(HAZE_NEAR, HAZE_FAR));
  }

  /** the scatter the trees of the last planting or replant come from, which the undergrowth follows */
  get scatter(): Scatter {
    return this.#scatter;
  }

  /** how many trees are planted now */
  get count(): number {
    return this.#count;
  }

  /** how many trees are drawn as models now; reads the field, so for a report, not for every frame */
  get meshCount(): number {
    let count = 0;
    this.field.forEachNear(() => count++);
    return count;
  }

  /** Lays the squares of the trees out around `camera` and moves the floor and the sky with it; before the budget's update. */
  follow(camera: Camera): void {
    this.#map.centerX = camera.position.x;
    this.#map.centerY = camera.position.z;
    this.#map.update();
    this.#floor.position.set(camera.position.x, 0, camera.position.z);
    this.#sky.position.copy(camera.position);
  }

  /**
   * Sways the trees in `wind` and drifts the patches of light over them, held still while `still`, then
   * picks the trees drawn as models for `camera` and uploads what was planted and written. Called before
   * every frame, after the budget's update, `time` in seconds.
   */
  update(camera: PerspectiveCamera, renderer: WebGPURenderer, time: number, wind: WindValues, still: boolean): void {
    const field = this.field;
    field.setUniform('time', time);
    field.setUniform('lightPatchesSpeed', still ? 0 : PATCHES_DRIFT);
    field.setUniform('waveAmplitude', wind.amplitude);
    field.setUniform('waveFrequency', wind.frequency);
    field.setUniform('waveSpeed', wind.speed);
    field.setUniform('windDirection', ...this.#windDirection);
    field.update(camera, renderer);
  }

  /** Draws the shadows of the trees for `camera` where they changed; after the `update()` of every field, before the frame is drawn. */
  drawShadows(camera: Camera, renderer: WebGPURenderer): void {
    this.shadows.update(camera, renderer);
  }

  /**
   * Plants the trees of `seed` in place of the trees of now: they dissolve out from `from` outwards, the
   * new ones grow in behind them, and {@link scatter} is the new scatter from here on.
   */
  replant(seed: number, from: {readonly x: number; readonly z: number}): void {
    this.#scatter = treeScatter(seed);
    this.#squares.replant({scatter: this.#scatter}, {...REPLANT, from});
  }

  /**
   * Puts the sun at `elevation` above the horizon and `azimuth` from +x towards +z, both in radians: the
   * light of the impostors, the models and the ground, the shadows of the trees, and the glow of the sky.
   */
  setSun(elevation: number, azimuth: number): void {
    this.#towardsSun.set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
    this.#sun.value.copy(this.#towardsSun);
    const {x, y, z} = this.#towardsSun;
    this.field.setUniform('impostorSun', x, y, z, 0);
    this.shadows.setSun(this.#towardsSun);
    // the glow of sky.webp lies towards +x of the dome
    this.#sky.rotation.y = -azimuth;
    this.#skyTurn.value = azimuth;
  }

  /** the direction towards the sun of the last {@link setSun}, for what the forest does not draw itself */
  get towardsSun(): Readonly<Vector3> {
    return this.#towardsSun;
  }

  /** A material of the glb, lit by `woodShade`: its map times the vertex colour, alpha test and sides kept. */
  #lit(source: Material, map: Texture): MeshBasicNodeMaterial {
    const material = this.#own(new MeshBasicNodeMaterial({side: source.side, alphaTest: source.alphaTest}));
    const texel = texture(map);
    const albedo = mul(texel.rgb, vertexColor().rgb) as unknown as Node<'vec3'>;
    material.colorNode = vec4(woodShade(albedo, normalWorld as unknown as Node<'vec3'>, this.#sun), texel.a);
    return material;
  }

  #own<M extends Material>(material: M): M {
    this.#materials.push(material);
    return material;
  }

  #ownGeometry<G extends BufferGeometry>(geometry: G): G {
    this.#geometries.push(geometry);
    return geometry;
  }

  /**
   * Releases what the forest built: the squares before their tile renderer, the map, the shadows and the
   * field, so that no square pending or dissolving reaches a disposed field and the shadows let go of the
   * field before it goes; the lit materials after the field that draws them. The sheets, the glb and the
   * textures stay the caller's.
   */
  dispose(): void {
    this.#squares.dispose();
    this.#tiles.dispose();
    this.#map.dispose();
    this.shadows.dispose();
    this.field.dispose();
    this.#group.removeFromParent();
    (this.#scene as Scene & {fogNode: Node | null}).fogNode = null;
    for (const material of this.#materials) material.dispose();
    for (const geometry of this.#geometries) geometry.dispose();
  }
}
