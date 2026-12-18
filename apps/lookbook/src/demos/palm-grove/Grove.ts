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
  BackSide,
  type BufferGeometry,
  Color,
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
  type Scene,
  Sphere,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {GroundShade} from './GroundShade';
import {NearPalms} from './nearPalms';
import {inShadow, palmShade} from './palmShade';
import {chunkPalms, type PalmPlace} from './scatter';

/** the nodes of `palms.glb`, in the order of `PalmPlace#growth` */
export const PALM_NAMES = ['palm_tall', 'palm_young', 'palm_pair'] as const;

/** the most palms drawn as meshes at a time */
export const MESH_LIMIT = 150;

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

/** An impostor palm lit by the light of the grove, that sways and can be hidden where its mesh takes over. */
const GrovePalm = defineSprite({
  base: gridBase({columns: 1, rows: 8}),
  features: [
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
  ],
});

type GroveApi = SpriteKindApiOf<typeof GrovePalm>;
type GrovePalmSprites = FeatureSprites<GroveApi>;

export interface GroveAssets {
  /** the three sheets, in the order of {@link PALM_NAMES} */
  sheets: readonly ImpostorSheet[];
  /** the three palms out of `palms.glb`, in the same order */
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

/**
 * The grove: the palms as impostors in chunks of one `FeatureSprites` per growth and square, the palms near
 * the camera as meshes, the dish they grow through, the sand with the shadows of `GroundShade`, the sky and
 * the haze. Everything is lit by `palmShade`.
 */
export class Grove {
  /** the direction towards the sun, for every material lit by `palmShade` */
  readonly #sun = uniform(new Vector3(0, 1, 0));
  /** `[time, strength]` of the sway, for the mesh palms; the sprites hold their own */
  readonly #sway = uniform(new Vector2(0, 0));
  readonly #scene: Scene;
  readonly #group = new Group();
  readonly #palms: Palm[];
  readonly #spriteMaterials: FeatureSpritesMaterial<GroveApi>[];
  readonly #chunks: GrovePalmSprites[] = [];
  readonly #near: NearPalms;
  readonly #nearGrowths: NearGrowth[];
  readonly #materials: Material[] = [];
  readonly #geometries: BufferGeometry[] = [];
  readonly #shade: GroundShade;
  readonly #sky: Mesh;
  readonly #dirtyChunks = new Set<GrovePalmSprites>();

  constructor(scene: Scene, places: readonly PalmPlace[], {sheets, palms, dish, sand, sky}: GroveAssets) {
    this.#scene = scene;
    scene.add(this.#group);

    // --- the impostors, in chunks -------------------------------------------------------------------
    this.#spriteMaterials = sheets.map((sheet) => new FeatureSpritesMaterial(GrovePalm, {...sheet.options}));
    const reach = sheets.map((sheet) => LARGEST * (sheet.center.length() + sheet.radius));
    const palmOf = new Map<PalmPlace, Palm>();
    for (const chunkPlaces of chunkPalms(places, CHUNK_SIZE).values()) {
      const growth = chunkPlaces[0]!.growth;
      const chunk = new FeatureSprites(GrovePalm, {
        capacity: chunkPlaces.length,
        material: this.#spriteMaterials[growth]!,
        attributeUsage: {static: ['position']},
      });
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
      this.#chunks.push(chunk);
      this.#group.add(chunk);
    }
    this.#palms = places.map((place) => palmOf.get(place)!);

    // --- the mesh palms near the camera --------------------------------------------------------------
    this.#near = new NearPalms(
      places.map(({x, z, yaw, scale, growth}) => {
        const {center, radius} = sheets[growth]!;
        const middle = new Vector3()
          .copy(center)
          .applyAxisAngle(new Vector3(0, 1, 0), yaw)
          .multiplyScalar(scale);
        return {x: x + middle.x, y: middle.y, z: z + middle.z, radius: radius * scale};
      }),
      MESH_LIMIT,
    );
    this.#nearGrowths = palms.map((palm) => this.#nearGrowth(palm));

    // --- the world: dish, sand, sky, haze --------------------------------------------------------------
    const dishMesh = dish.getObjectByName('dish') as Mesh<BufferGeometry, Material>;
    const drift = dish.getObjectByName('drift') as Mesh;
    const rim = Math.max(...places.map(({x, z}) => Math.hypot(x, z)));
    this.#shade = new GroundShade({sheets, places, dish: dishMesh.geometry, extent: rim + SHADOW_REACH});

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
    const plane = this.#ownGeometry(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2));
    this.#group.add(new Mesh(plane, ground));

    const driftMaterial = this.#own(new MeshBasicNodeMaterial());
    driftMaterial.colorNode = sandLit(normalWorld as unknown as Node<'vec3'>);
    drift.material = driftMaterial;

    dishMesh.material = this.#lit(dishMesh.material, (dishMesh.material as Material & {map: Texture}).map);
    this.#group.add(dishMesh, drift);

    sky.colorSpace = SRGBColorSpace;
    const skyMaterial = this.#own(new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false}));
    skyMaterial.colorNode = texture(sky, equirectUV(normalize(positionLocal)));
    this.#sky = new Mesh(this.#ownGeometry(new SphereGeometry(1500, 64, 32)), skyMaterial);
    this.#sky.renderOrder = -1;
    this.#group.add(this.#sky);

    scene.fog = new Fog(new Color('#d6b5a0'), 80, 900);
  }

  /** how many palms are drawn as meshes now */
  get meshCount(): number {
    return this.#near.near.size;
  }

  /**
   * Puts the sun at `elevation` above the horizon and `azimuth` from +x towards +z, both in radians: the
   * light of every material, the shadows on the sand and the glow of the sky.
   */
  setSun(elevation: number, azimuth: number): void {
    const towardsSun = new Vector3(
      Math.cos(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.sin(azimuth) * Math.cos(elevation),
    );
    this.#sun.value.copy(towardsSun);
    for (const material of this.#spriteMaterials) material.setUniform('impostorSun', towardsSun.x, towardsSun.y, towardsSun.z, 0);
    this.#shade.setSun(towardsSun);
    // the glow of sky.webp lies towards +x of the dome
    this.#sky.rotation.y = -azimuth;
  }

  /**
   * Hands the palms nearer than `reach` radii to the camera over to the meshes, sways the crowns, moves the
   * near shadow map along and draws what of the shadows the sun or the camera moved. Called before every frame.
   */
  update(renderer: WebGPURenderer, camera: Vector3, reach: number, time: number, swayStrength: number): void {
    this.#sky.position.copy(camera);
    this.#shade.follow(camera);
    this.#shade.render(renderer);
    for (const material of this.#spriteMaterials) material.setUniform('palmSway', time, swayStrength);
    this.#sway.value.set(time, swayStrength);
    if (this.#near.update(camera, reach)) this.#handOver();
  }

  #handOver(): void {
    for (const index of this.#near.entered) this.#show(index, 0);
    for (const index of this.#near.left) this.#show(index, 1);
    for (const chunk of this.#dirtyChunks) chunk.update();
    this.#dirtyChunks.clear();

    const counts = this.#nearGrowths.map(() => 0);
    const at = new Matrix4();
    const placed = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const scale = new Vector3();
    const foot = new Vector3();
    for (const index of this.#near.near) {
      const {x, z, yaw, scale: size, growth} = this.#palms[index]!.place;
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

  #show(index: number, visible: 0 | 1): void {
    const {chunk, sprite} = this.#palms[index]!;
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
    this.#group.removeFromParent();
    this.#scene.fog = null;
    for (const chunk of this.#chunks) chunk.dispose();
    for (const material of this.#spriteMaterials) material.dispose();
    for (const {meshes, feet} of this.#nearGrowths) {
      for (const mesh of meshes) mesh.dispose();
      feet.dispose();
    }
    for (const material of this.#materials) material.dispose();
    for (const geometry of this.#geometries) geometry.dispose();
    this.#shade.dispose();
  }
}
