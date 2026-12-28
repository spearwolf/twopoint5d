import {
  bakeImpostor,
  FieldSquares,
  GroundShadowMap,
  ImpostorField,
  type ImpostorShade,
  type ImpostorSheet,
  impostorLight,
  Map2D,
  Map2DTileRenderer,
  type PlantingBudget,
  RectangularVisibilityArea,
  wave,
} from '@spearwolf/twopoint5d';
import {
  dot,
  float,
  mix,
  normalize,
  normalViewGeometry,
  normalWorld,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  texture,
  vec3,
  vec4,
  vertexColor,
  cameraPosition,
  max,
  pow,
} from 'three/tsl';
import {
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  type MeshStandardMaterial,
  MeshStandardNodeMaterial,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {type Atmosphere, type N, SUN, WIND} from './atmosphere';
import type {Obstacles} from './Obstacles';
import {type Place, TREE_SQUARE, TREES, treesOf, type Tree, TRUNKS} from './places';

/** the pictures of a sheet along each side, and the texels of each; six sheets take some 150 MB */
const BAKE = {views: 12, cellSize: 128} as const;

/** the side of the square around the rider trees stand in, in metres; beyond it the far country shows its woods by their colour */
export const TREE_VIEW = 1360;

/** the trees drawn as models at a time */
const NEAR_LIMIT = 60;

/**
 * The light on a crown: two edges, soft as a brush makes them, and the sun shining through the leaves where one looks
 * against it. The same function lights the model and its impostor.
 */
const treeShade =
  (air: Atmosphere): ImpostorShade =>
  (albedo: N, normal: N, towardsSun: N) => {
    const facing = dot(normal, towardsSun);
    const lit = smoothstep(-0.08, 0.06, facing)
      .mul(0.62)
      .add(smoothstep(0.34, 0.5, facing).mul(0.38));
    const open = float(1).sub(air.cloudShadeAt(positionWorld.xz).mul(0.75));
    const shaded = air.light(albedo, lit.mul(open));
    const view = normalize((positionWorld as N).sub(cameraPosition));
    const through = pow(max(dot(view, towardsSun), 0), 4)
      .mul(open)
      .mul(smoothstep(0.35, -0.3, facing));
    const warm = shaded.add(
      albedo
        .mul(vec3(1.1, 1.15, 0.35))
        .mul(through)
        .mul(0.7),
    );
    const top = mix(warm, warm.mul(vec3(1.12, 1.1, 0.95)), smoothstep(0.55, 0.95, normal.y).mul(lit));
    return air.haze(top, positionWorld);
  };

/**
 * The trees: models near the eye and impostors far off, in one `ImpostorField`, swaying in one wind. Their shadows
 * come out of a `GroundShadowMap`, which lies on the plane y = 0. The land here has hills, so the map looks at a twin of
 * the field that is planted flat and never drawn: every shadow starts at the foot of its tree, whatever its height.
 */
export class Woods {
  readonly root = new Group();
  readonly #field: ImpostorField;
  readonly #flat: ImpostorField;
  readonly #shadows = new GroundShadowMap({nearHalf: 48, middleHalf: 210, farHalf: 720, mapSize: 2048, endless: true});
  readonly #map = new Map2D();
  readonly #layers: {squares: {dispose(): void}; tiles: Map2DTileRenderer}[] = [];
  // the trees of a square, worked out once for the field and its twin; the second to ask takes them away
  readonly #shared = new Map<string, (Place & {species: Tree})[]>();
  readonly #sheets: ImpostorSheet[] = [];
  readonly #materials: Material[] = [];

  static async grow(
    renderer: WebGPURenderer,
    scene: Scene,
    air: Atmosphere,
    models: Object3D,
    {budget, obstacles}: {budget: PlantingBudget; obstacles: Obstacles},
    onTree: (tree: Tree) => Promise<unknown>,
  ): Promise<Woods> {
    const woods = new Woods(air);
    try {
      for (const tree of TREES) {
        await onTree(tree);
        await woods.#addSpecies(renderer, air, tree, models);
      }
      woods.#layOut(budget, obstacles);
    } catch (error) {
      woods.dispose();
      throw error;
    }
    scene.add(woods.root);
    return woods;
  }

  private constructor(air: Atmosphere) {
    const sway = wave({weight: 'height', axis: 'wind'});
    const shared = {features: [sway] as const, chunkSize: TREE_SQUARE};
    this.#field = new ImpostorField({
      ...shared,
      spriteFeatures: [impostorLight({shade: treeShade(air)})],
      nearLimit: NEAR_LIMIT,
      texelZoom: 1.25,
    });
    this.#flat = new ImpostorField({...shared, nearLimit: 1, reach: 6});
    this.#field.setUniform('impostorSun', SUN.x, SUN.y, SUN.z, 0);
    for (const field of [this.#field, this.#flat]) {
      field.setUniform('windDirection', WIND.x, WIND.y);
      field.setUniform('waveFrequency', 1 / 34);
    }
    this.root.add(this.#field);
    this.#shadows.setSun(SUN);
    this.#shadows.add(this.#flat);
  }

  async #addSpecies(renderer: WebGPURenderer, air: Atmosphere, tree: Tree, models: Object3D): Promise<void> {
    const model = models.getObjectByName(tree);
    if (model === undefined) throw new Error(`trees.glb has no node named ${tree}`);
    // a card of leaves carries the normal of the cloud it belongs to: seen from behind it must not be turned round
    model.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const {map, side, alphaTest, name} = part.material as MeshStandardMaterial;
      if (side !== DoubleSide) return;
      const leaves = new MeshStandardNodeMaterial({map, side, alphaTest, vertexColors: true, name});
      leaves.normalNode = normalViewGeometry;
      this.#materials.push(leaves);
      part.material = leaves;
    });
    const sheet = await bakeImpostor(renderer, model, BAKE);
    this.#sheets.push(sheet);
    const lit: Material[] = [];
    model.traverseVisible((part) => {
      if (part instanceof Mesh) lit.push(this.#lit(air, part.material as MeshStandardMaterial));
    });
    const height = sheet.center.y * 2;
    const species = this.#field.addSpecies(tree, {sheet, parts: model, materials: lit});
    const twin = this.#flat.addSpecies(tree, {sheet, parts: model});
    for (const kind of [species, twin]) kind.setUniform('waveHeight', height);
  }

  /** Hands both fields to one `Map2D`, whose squares they plant and free as the rider moves on. */
  #layOut(budget: PlantingBudget, obstacles: Obstacles): void {
    const share = (col: number, row: number): (Place & {species: Tree})[] => {
      const key = `${col},${row}`;
      const known = this.#shared.get(key);
      if (known) {
        this.#shared.delete(key);
        return known;
      }
      const trees = treesOf(col, row);
      // a square she turned away from between the two may stay: few, and the oldest goes
      if (this.#shared.size > 400) this.#shared.delete(this.#shared.keys().next().value!);
      this.#shared.set(key, trees);
      return trees;
    };
    const radiusOf = ({species, scale = 1}: {species: string; scale?: number}): number => TRUNKS[species as Tree] * scale;
    const standing = new WeakMap<object, [number, number, number]>();
    const layers = [
      new FieldSquares(this.#field, share, {
        budget,
        init: (tree, place) => {
          const circle: [number, number, number] = [place.x, place.z, radiusOf(place)];
          standing.set(tree, circle);
          obstacles.add(...circle);
        },
        onFree: (tree) => {
          const circle = standing.get(tree);
          if (circle) obstacles.remove(...circle);
        },
      }),
      new FieldSquares(this.#flat, (col, row) => share(col, row).map((place) => ({...place, y: 0})), {budget}),
    ];
    this.#map.tileWidth = this.#map.tileHeight = TREE_SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(TREE_VIEW, TREE_VIEW);
    for (const squares of layers) {
      const tiles = new Map2DTileRenderer(squares);
      this.#map.addTileRenderer(tiles);
      this.#layers.push({squares, tiles});
    }
  }

  #lit(air: Atmosphere, source: MeshStandardMaterial): Material {
    const material = new MeshBasicNodeMaterial({side: source.side, alphaTest: source.alphaTest, fog: false});
    const texel: N = source.map ? texture(source.map) : vec4(1);
    material.colorNode = vec4(
      treeShade(air)(
        texel.rgb.mul(vertexColor().rgb),
        (source.side === DoubleSide ? normalWorldGeometry : normalWorld) as never,
        air.sun as never,
      ) as N,
      texel.a,
    );
    this.#materials.push(material);
    return material;
  }

  /** Lays the squares of the trees out around the rider; before the update of the budget. */
  follow({x, z}: Readonly<Vector3>): void {
    this.#map.centerX = x;
    this.#map.centerY = z;
    this.#map.update();
  }

  /** How deep a place on the ground lies in the shadow of the trees, 0 to 1. */
  shadeAt = (xz: N): N => this.#shadows.shadeAt(xz) as N;

  /** Sways the trees, picks the models and draws what of the shadows changed. Called before every frame. */
  update(camera: PerspectiveCamera, renderer: WebGPURenderer, time: number, wind: number): void {
    for (const field of [this.#field, this.#flat]) {
      field.setUniform('time', time);
      field.setUniform('waveAmplitude', 0.1 + 0.42 * wind);
      field.setUniform('waveSpeed', 0.22 + 0.24 * wind);
      field.update(camera, renderer);
    }
    this.#shadows.update(camera, renderer);
  }

  dispose(): void {
    for (const {squares} of this.#layers) squares.dispose();
    for (const {tiles} of this.#layers) tiles.dispose();
    this.#map.dispose();
    this.#shadows.dispose();
    this.#field.dispose();
    this.#flat.dispose();
    for (const sheet of this.#sheets) sheet.dispose();
    for (const material of this.#materials) material.dispose();
    this.root.removeFromParent();
  }
}
