import {
  defineFeature,
  defineSprite,
  FeatureSprites,
  FeatureSpritesMaterial,
  gridBase,
  ImpostorColor,
  ImpostorHull,
  ImpostorPlacement,
  ImpostorScale,
  type ImpostorSheet,
  ImpostorSurface,
  ImpostorView,
  impostorLight,
  InstancePosition,
  MeshOrder,
  type SpriteKindApiOf,
  type SpriteOf,
  Visible,
  Yaw,
} from '@spearwolf/twopoint5d';
import {
  add,
  equirectUV,
  float,
  instancedBufferAttribute,
  mix,
  mul,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  sin,
  sub,
  texture,
  uniform,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
import {
  AdditiveBlending,
  BackSide,
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FloatType,
  Fog,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  type Scene,
  Sphere,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {type DrawAs, rectangleHulls, type SheetShape} from './diagnostics';
import {GroundShade} from './GroundShade';
import {NearPalms, type PalmSphere} from './nearPalms';
import {COUNT_ONE, INK_LINES, INK_WEIGHTS, PalmInk} from './palmInks';
import {inShadow, palmShade} from './palmShade';
import {chunkPalms, type PalmPlace} from './scatter';

/** the nodes of `palms.glb`, in the order of `PalmPlace#growth` */
export const PALM_NAMES = ['palm_tall', 'palm_young', 'palm_pair'] as const;

/** the most palms drawn as meshes at a time */
export const MESH_LIMIT = 150;

/** texels per row of `impostorHull` */
const HULL_TEXELS = 10;

/** the side of a chunk of sprites, in metres */
const CHUNK_SIZE = 120;

/** how far the shadow of the tallest palm reaches beyond its foot under the low sun, and some more, in metres */
const SHADOW_REACH = 40;

/** the largest scale of a palm, see `scatterPalms()` */
const LARGEST = 1.2;

/** metres of sand per tile of `sand.webp` */
const SAND_TILE = 8;

/** the direction the wind blows the crowns */
const WIND = new Vector3(0.8, 0, 0.6);

/**
 * How far the wind bends a palm at `height` metres above its foot: the crown sways, the foot stands. The
 * phase hangs on where the palm stands, so a gust runs across the grove, and both the sprite and the mesh
 * of one palm get the same. `sway` is `[time, strength]`.
 */
const swayOffset = (height: Node<'float'>, foot: Node<'vec3'>, sway: Node<'vec2'>): Node<'vec3'> => {
  const phase = add(mul(foot.x, 0.11), mul(foot.z, 0.07));
  const wave = add(sin(add(mul(sway.x, 1.3), phase)), mul(sin(add(mul(sway.x, 2.9), mul(phase, 1.7))), 0.35));
  const bend = mul(height, height, 0.01, sway.y, wave);
  return mul(vec3(WIND.x, 0, WIND.z), bend) as unknown as Node<'vec3'>;
};

/** The sway as a mesh stage of the sprites. It goes by the height of the vertex above the foot, never by its uv. */
const PalmSway = defineFeature({
  name: 'palmSway',
  requires: ['instancePosition'],
  uniforms: {palmSway: [0, 0]},
  mesh: {
    order: MeshOrder.Offset,
    transform: (position, {attribute, uniform}) => {
      const foot = attribute<'vec3'>('instancePosition');
      return add(
        position,
        swayOffset(sub(position.y, foot.y) as unknown as Node<'float'>, foot, uniform<'vec2'>('palmSway')),
      ) as unknown as Node<'vec3'>;
    },
  },
});

const PALM_FEATURES = [
  InstancePosition,
  Yaw,
  ImpostorScale,
  ImpostorView,
  ImpostorHull,
  ImpostorSurface,
  ImpostorPlacement,
  ImpostorColor,
  impostorLight({shade: palmShade}),
  PalmSway,
  Visible,
] as const;

/** An impostor palm lit by the light of the grove, that sways and can be hidden where its mesh takes over. */
const GrovePalm = defineSprite({base: gridBase({columns: 1, rows: 8}), features: [...PALM_FEATURES]});

/**
 * The same palm under the ink of the diagnostic views. `PalmInk` adds no attribute, so the geometry of a
 * chunk of `GrovePalm` is its geometry as well, and its material takes the material slot of the chunk.
 */
const InkedPalm = defineSprite({base: gridBase({columns: 1, rows: 8}), features: [...PALM_FEATURES, PalmInk]});

type GroveApi = SpriteKindApiOf<typeof GrovePalm>;
type GrovePalmSprites = FeatureSprites<GroveApi>;

/** What the sprites of the grove show: the picture, how often each pixel is shaded, the cut, or the weights of the three pictures. */
export type GroveView = 'picture' | 'overdraw' | 'cut' | 'weights';

/** The materials one growth draws its chunks with, one per view, and the cuts of its sheet as tight rectangles. */
interface GrowthLook {
  readonly sheet: ImpostorSheet;
  /** the cut of the sheet, as rows of floats */
  readonly hulls: Float32Array;
  readonly rectangles: DataTexture;
  readonly picture: FeatureSpritesMaterial<GroveApi>;
  /** the lines of the cut and the weights */
  readonly inked: FeatureSpritesMaterial<SpriteKindApiOf<typeof InkedPalm>>;
  readonly overdraw: FeatureSpritesMaterial<GroveApi>;
}

/** The palms of one planting: the places, the chunks of sprites with the look of their growth, and which palms are meshes now. */
interface Planting {
  readonly places: readonly PalmPlace[];
  readonly spheres: readonly PalmSphere[];
  readonly near: NearPalms;
  readonly looks: GrowthLook[];
  readonly chunks: Map<GrovePalmSprites, GrowthLook>;
  readonly palms: Palm[];
}

export interface GroveAssets {
  /** the three palms out of `palms.glb`, in the order of {@link PALM_NAMES} */
  palms: readonly Object3D[];
  /** the scene of `dish.glb` */
  dish: Object3D;
  sand: Texture;
  sky: Texture;
}

/** A palm as the page draws it: as a sprite in its chunk, or as a mesh near the camera. */
interface Palm {
  readonly place: PalmPlace;
  readonly chunk: GrovePalmSprites;
  readonly sprite: SpriteOf<typeof GrovePalm>;
}

/** The mesh palms of one growth: an `InstancedMesh` per mesh of the palm, and the foot of each copy for the sway. */
interface NearGrowth {
  readonly meshes: InstancedMesh[];
  readonly locals: Matrix4[];
  readonly feet: InstancedBufferAttribute;
}

/** The far map reaches this far past the outermost palm, for its shadow under a low sun, in metres. */
const rimOf = (places: readonly PalmPlace[]): number => Math.max(...places.map(({x, z}) => Math.hypot(x, z))) + SHADOW_REACH;

/** The rows of floats a sheet cuts its sprites by, out of its texture `impostorHull`. */
const hullsOf = (sheet: ImpostorSheet): Float32Array => {
  const data = (sheet.options.textures.impostorHull.image as {data?: unknown} | null)?.data;
  if (!(data instanceof Float32Array)) throw new Error('Grove: the impostorHull of a sheet holds no rows of floats');
  return data;
};

/**
 * The grove: the palms as impostors in chunks of one `FeatureSprites` per growth and square, the palms near
 * the camera as meshes, the dish they grow through, the sand with the shadows of `GroundShade`, the sky and
 * the haze. Everything is lit by `palmShade`. The palms are planted by {@link plant}, anew as often as the
 * page asks; the world stays.
 */
export class Grove {
  /** the direction towards the sun, for every material lit by `palmShade` */
  readonly #sun = uniform(new Vector3(0, 1, 0));
  /** `[time, strength]` of the sway, for the mesh palms; the sprites hold their own */
  readonly #sway = uniform(new Vector2(0, 0));
  readonly #scene: Scene;
  readonly #group = new Group();
  readonly #nearGrowths: NearGrowth[];
  /** the material each mesh of the near palms is lit with, for when the overdraw view gives it back */
  readonly #litMeshes = new Map<InstancedMesh, Material>();
  readonly #meshOverdraw: MeshBasicNodeMaterial;
  readonly #materials: Material[] = [];
  readonly #geometries: BufferGeometry[] = [];
  readonly #shade: GroundShade;
  readonly #sky: Mesh;
  /** the sand, the dish, the drift and the sky, which the overdraw view hides */
  readonly #world: Object3D[];
  readonly #dirtyChunks = new Set<GrovePalmSprites>();
  #planting: Planting | undefined;
  /** elevation and azimuth of the sun, for the palms of the next planting */
  #sunAngles: [number, number] = [Math.PI / 4, 0];
  #drawAs: DrawAs = 'cut';
  #view: GroveView = 'picture';

  constructor(scene: Scene, {palms, dish, sand, sky}: GroveAssets) {
    this.#scene = scene;
    scene.add(this.#group);

    // --- the mesh palms near the camera, at most MESH_LIMIT of each growth ---------------------------
    this.#meshOverdraw = this.#own(
      new MeshBasicNodeMaterial({
        transparent: true,
        blending: AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    this.#meshOverdraw.outputNode = COUNT_ONE;
    // three draws a transparent material of both sides twice, one side at a time; once draws as many fragments
    this.#meshOverdraw.forceSinglePass = true;
    this.#nearGrowths = palms.map((palm) => this.#nearGrowth(palm));

    // --- the world: dish, sand, sky, haze --------------------------------------------------------------
    const dishMesh = dish.getObjectByName('dish') as Mesh<BufferGeometry, Material>;
    const drift = dish.getObjectByName('drift') as Mesh;
    this.#shade = new GroundShade(dishMesh.geometry);

    sand.colorSpace = SRGBColorSpace;
    sand.wrapS = sand.wrapT = RepeatWrapping;
    sand.anisotropy = 16;
    const sandAt = texture(sand, mul(positionWorld.xz, 1 / SAND_TILE)).rgb as unknown as Node<'vec3'>;
    const sandLit = (normal: Node<'vec3'>) =>
      vec4(
        mix(
          palmShade(sandAt, normal, this.#sun),
          inShadow(sandAt),
          this.#shade.shadeAt(positionWorld.xz as unknown as Node<'vec2'>),
        ),
        1,
      );

    const ground = this.#own(new MeshBasicNodeMaterial());
    ground.colorNode = sandLit(vec3(0, 1, 0) as unknown as Node<'vec3'>);
    const plane = new Mesh(this.#ownGeometry(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2)), ground);

    const driftMaterial = this.#own(new MeshBasicNodeMaterial());
    driftMaterial.colorNode = sandLit(normalWorld as unknown as Node<'vec3'>);
    drift.material = driftMaterial;

    dishMesh.material = this.#lit(dishMesh.material, (dishMesh.material as Material & {map: Texture}).map);

    sky.colorSpace = SRGBColorSpace;
    const skyMaterial = this.#own(new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false}));
    skyMaterial.colorNode = texture(sky, equirectUV(normalize(positionLocal)));
    this.#sky = new Mesh(this.#ownGeometry(new SphereGeometry(1500, 64, 32)), skyMaterial);
    this.#sky.renderOrder = -1;

    this.#world = [plane, dishMesh, drift, this.#sky];
    this.#group.add(...this.#world);
    scene.fog = new Fog(new Color('#d6b5a0'), 80, 900);
  }

  /**
   * Plants the palms at `places`, each of the growth of its sheet in `sheets` (in the order of
   * {@link PALM_NAMES}), in place of the palms before. The sheets stay the caller's; they are drawn until
   * the next planting, {@link uproot} or {@link dispose}.
   */
  plant(places: readonly PalmPlace[], sheets: readonly ImpostorSheet[]): void {
    this.uproot();
    // the bounding spheres, for the hand-over to the meshes
    const spheres = places.map(({x, z, yaw, scale, growth}) => {
      const {center, radius} = sheets[growth]!;
      const middle = new Vector3()
        .copy(center)
        .applyAxisAngle(new Vector3(0, 1, 0), yaw)
        .multiplyScalar(scale);
      return {x: x + middle.x, y: middle.y, z: z + middle.z, radius: radius * scale};
    });
    // kept before anything is built, so that what was built before a throw goes with the next uproot()
    const planting: Planting = {
      places,
      spheres,
      near: new NearPalms(spheres, MESH_LIMIT),
      looks: [],
      chunks: new Map(),
      palms: [],
    };
    this.#planting = planting;

    // --- the materials of each growth ---------------------------------------------------------------
    for (const sheet of sheets) {
      const hulls = hullsOf(sheet);
      const rectangles = new DataTexture(
        rectangleHulls(hulls),
        HULL_TEXELS,
        hulls.length / (HULL_TEXELS * 4),
        RGBAFormat,
        FloatType,
      );
      rectangles.needsUpdate = true;
      const {textures} = sheet.options;
      const look: GrowthLook = {
        sheet,
        hulls,
        rectangles,
        picture: new FeatureSpritesMaterial(GrovePalm, {...sheet.options}),
        inked: new FeatureSpritesMaterial(InkedPalm, {
          ...sheet.options,
          textures: {...textures, palmInkSheet: textures.impostorColor},
        }),
        // every fragment of a sprite counts once: none is dropped by the alpha test, and none hidden by depth
        overdraw: new FeatureSpritesMaterial(GrovePalm, {
          ...sheet.options,
          transparent: true,
          blending: AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        }),
      };
      planting.looks.push(look);
      look.overdraw.alphaTestNode = float(-1);
      look.overdraw.outputNode = COUNT_ONE;
    }

    // --- the impostors, in chunks -------------------------------------------------------------------
    const reach = sheets.map((sheet) => LARGEST * (sheet.center.length() + sheet.radius));
    const palmOf = new Map<PalmPlace, Palm>();
    for (const chunkPlaces of chunkPalms(places, CHUNK_SIZE).values()) {
      const growth = chunkPlaces[0]!.growth;
      const look = planting.looks[growth]!;
      const chunk = new FeatureSprites(GrovePalm, {
        capacity: chunkPlaces.length,
        material: look.picture,
        attributeUsage: {static: ['position']},
      });
      planting.chunks.set(chunk, look);
      for (const place of chunkPlaces) {
        const sprite = chunk.createSprite()!;
        sprite.setPosition(place.x, 0, place.z);
        sprite.yaw = place.yaw;
        sprite.scale = place.scale;
        palmOf.set(place, {place, chunk, sprite});
      }
      chunk.update();
      // what three.js tests against the view: the feet of the palms and the reach of the largest
      const sphere = new Sphere().setFromPoints(chunkPlaces.map(({x, z}) => new Vector3(x, 0, z)));
      sphere.radius += reach[growth]!;
      chunk.geometry!.boundingSphere = sphere;
      chunk.frustumCulled = true;
      this.#group.add(chunk);
    }
    planting.palms.push(...places.map((place) => palmOf.get(place)!));

    this.#shade.plant(sheets, places, rimOf(places));
    this.#applyLook();
    this.setSun(...this.#sunAngles);
  }

  /** Takes the palms away, with their shadows and the materials of their sprites; the sheets stay the caller's. */
  uproot(): void {
    const planting = this.#planting;
    if (planting === undefined) return;
    this.#planting = undefined;
    this.#dirtyChunks.clear();
    for (const chunk of planting.chunks.keys()) {
      chunk.removeFromParent();
      chunk.dispose();
    }
    for (const {picture, inked, overdraw, rectangles} of planting.looks) {
      picture.dispose();
      inked.dispose();
      overdraw.dispose();
      rectangles.dispose();
    }
    for (const {meshes} of this.#nearGrowths) for (const mesh of meshes) mesh.count = 0;
    this.#shade.uproot();
  }

  /** the places of the palms planted now */
  get places(): readonly PalmPlace[] {
    return this.#planting?.places ?? [];
  }

  /** the bounding sphere of each palm, in the order of {@link places} */
  get spheres(): readonly PalmSphere[] {
    return this.#planting?.spheres ?? [];
  }

  /** the palms drawn as meshes now, by their index in {@link places} */
  get meshPalms(): ReadonlySet<number> {
    return this.#planting?.near.near ?? new Set();
  }

  /** how many palms are drawn as meshes now */
  get meshCount(): number {
    return this.meshPalms.size;
  }

  /** the sheet of each growth with the cuts its sprites are drawn with now, none for the square */
  get sheetShapes(): SheetShape[] {
    return (this.#planting?.looks ?? []).map(({sheet, hulls, rectangles}) => ({
      views: sheet.views,
      radius: sheet.radius,
      center: sheet.center,
      hulls: {cut: hulls, rectangle: rectangles.image.data as Float32Array, square: undefined}[this.#drawAs],
    }));
  }

  /**
   * How the sprites are cut: to their strip (`impostorHull` of the sheet), to the tight rectangle of the
   * same strip (a texture of the same kind, which the materials take without a new shader), or not at all
   * (no texture, which builds the shaders anew).
   */
  get drawAs(): DrawAs {
    return this.#drawAs;
  }

  set drawAs(drawAs: DrawAs) {
    this.#drawAs = drawAs;
    this.#applyLook();
  }

  /** What the sprites show; the overdraw view hides the world, and its counts want the ramp of `overdrawRamp`. */
  get view(): GroveView {
    return this.#view;
  }

  set view(view: GroveView) {
    this.#view = view;
    this.#applyLook();
  }

  #applyLook(): void {
    const view = this.#view;
    for (const look of this.#planting?.looks ?? []) {
      const hull = {cut: look.sheet.options.textures.impostorHull, rectangle: look.rectangles, square: undefined}[this.#drawAs];
      for (const material of [look.picture, look.inked, look.overdraw]) material.setTexture('impostorHull', hull);
      look.inked.setUniform('palmInk', view === 'weights' ? INK_WEIGHTS : INK_LINES);
    }
    for (const [chunk, look] of this.#planting?.chunks ?? []) {
      // a material in the slot draws the geometry of the chunk, while the chunk speaks to its own material
      chunk.material = {
        picture: look.picture,
        overdraw: look.overdraw,
        cut: look.inked as unknown as FeatureSpritesMaterial<GroveApi>,
        weights: look.inked as unknown as FeatureSpritesMaterial<GroveApi>,
      }[view];
    }
    for (const [mesh, lit] of this.#litMeshes) mesh.material = view === 'overdraw' ? this.#meshOverdraw : lit;
    for (const object of this.#world) object.visible = view !== 'overdraw';
  }

  /**
   * Puts the sun at `elevation` above the horizon and `azimuth` from +x towards +z, both in radians: the
   * light of every material, the shadows on the sand and the glow of the sky.
   */
  setSun(elevation: number, azimuth: number): void {
    this.#sunAngles = [elevation, azimuth];
    const towardsSun = new Vector3(
      Math.cos(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.sin(azimuth) * Math.cos(elevation),
    );
    this.#sun.value.copy(towardsSun);
    for (const material of this.#spriteMaterials()) {
      material.setUniform('impostorSun', towardsSun.x, towardsSun.y, towardsSun.z, 0);
    }
    this.#shade.setSun(towardsSun);
    // the glow of sky.webp lies towards +x of the dome
    this.#sky.rotation.y = -azimuth;
  }

  *#spriteMaterials(): Generator<FeatureSpritesMaterial<GroveApi> | FeatureSpritesMaterial<SpriteKindApiOf<typeof InkedPalm>>> {
    for (const {picture, inked, overdraw} of this.#planting?.looks ?? []) yield* [picture, inked, overdraw];
  }

  /**
   * Hands the palms nearer than `reach` radii to the camera over to the meshes — none for a reach of 0 —,
   * sways the crowns, moves the near shadow map along and draws what of the shadows the sun or the camera
   * moved. Called before every frame.
   */
  update(renderer: WebGPURenderer, camera: Vector3, reach: number, time: number, swayStrength: number): void {
    this.#sky.position.copy(camera);
    this.#shade.follow(camera);
    this.#shade.render(renderer);
    for (const material of this.#spriteMaterials()) material.setUniform('palmSway', time, swayStrength);
    this.#sway.value.set(time, swayStrength);
    if (this.#planting?.near.update(camera, reach)) this.#handOver(this.#planting);
  }

  #handOver({near, palms}: Planting): void {
    for (const index of near.entered) this.#show(palms[index]!, 0);
    for (const index of near.left) this.#show(palms[index]!, 1);
    for (const chunk of this.#dirtyChunks) chunk.update();
    this.#dirtyChunks.clear();

    const counts = this.#nearGrowths.map(() => 0);
    const at = new Matrix4();
    const placed = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const scale = new Vector3();
    const foot = new Vector3();
    for (const index of near.near) {
      const {x, z, yaw, scale: size, growth} = palms[index]!.place;
      const {meshes, locals, feet} = this.#nearGrowths[growth]!;
      const k = counts[growth]!++;
      at.compose(foot.set(x, 0, z), turn.setFromAxisAngle(up, yaw), scale.setScalar(size));
      meshes.forEach((mesh, m) => mesh.setMatrixAt(k, placed.multiplyMatrices(at, locals[m]!)));
      feet.setXYZ(k, x, 0, z);
    }
    this.#nearGrowths.forEach(({meshes, feet}, growth) => {
      for (const mesh of meshes) {
        mesh.count = counts[growth]!;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      feet.needsUpdate = true;
    });
  }

  #show({chunk, sprite}: Palm, visible: 0 | 1): void {
    sprite.visible = visible;
    chunk.spritePool!.touchVO(sprite, 'visible');
    this.#dirtyChunks.add(chunk);
  }

  #nearGrowth(palm: Object3D): NearGrowth {
    palm.updateWorldMatrix(true, true);
    const toPalm = palm.matrixWorld.clone().invert();
    const feet = new InstancedBufferAttribute(new Float32Array(MESH_LIMIT * 3), 3);
    const foot = instancedBufferAttribute(feet) as unknown as Node<'vec3'>;
    const meshes: InstancedMesh[] = [];
    const locals: Matrix4[] = [];
    palm.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const source = part.material as Material & {map: Texture; alphaTest: number};
      const material = this.#lit(source, source.map);
      // after the instance matrix: positionLocal is where the vertex stands in the grove
      material.positionNode = add(
        positionLocal,
        swayOffset(sub(positionLocal.y, foot.y) as unknown as Node<'float'>, foot, this.#sway as unknown as Node<'vec2'>),
      );
      const mesh = new InstancedMesh(part.geometry, material, MESH_LIMIT);
      mesh.count = 0;
      meshes.push(mesh);
      locals.push(toPalm.clone().multiply(part.matrixWorld));
      this.#litMeshes.set(mesh, material);
      this.#group.add(mesh);
    });
    return {meshes, locals, feet};
  }

  /** A material of the glb, lit by `palmShade`: its map times the vertex colour, alpha test and sides kept. */
  #lit(source: Material, map: Texture): MeshBasicNodeMaterial {
    const material = this.#own(new MeshBasicNodeMaterial({side: source.side, alphaTest: source.alphaTest}));
    const texel = texture(map);
    const albedo = mul(texel.rgb, vertexColor().rgb) as unknown as Node<'vec3'>;
    material.colorNode = vec4(palmShade(albedo, normalWorld as unknown as Node<'vec3'>, this.#sun), texel.a);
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

  /** Releases what the grove built; the sheets, the glb and the textures stay the caller's. */
  dispose(): void {
    this.uproot();
    this.#group.removeFromParent();
    this.#scene.fog = null;
    for (const {meshes, feet} of this.#nearGrowths) {
      for (const mesh of meshes) mesh.dispose();
      feet.dispose();
    }
    for (const material of this.#materials) material.dispose();
    for (const geometry of this.#geometries) geometry.dispose();
    this.#shade.dispose();
  }
}
