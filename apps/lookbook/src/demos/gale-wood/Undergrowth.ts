import {
  AtlasFrame,
  AxisBillboardPlacement,
  ColorOrder,
  defineFeature,
  defineSprite,
  Dissolve,
  Emissive,
  FieldSquares,
  type GroundShadowMap,
  gridBase,
  groundShade,
  InstancePosition,
  LightPatches,
  Map2D,
  Map2DTileRenderer,
  type PlantingBudget,
  QuadSize,
  RectangularVisibilityArea,
  type Scatter,
  type ScatterPlace,
  SpriteField,
  type SpriteFieldHandle,
  type SpriteKind,
  type SpriteKindApiOf,
  type TextureAtlas,
  type TextureAtlasFrame,
  TextureColor,
  type WindValues,
  wave,
} from '@spearwolf/twopoint5d';
import {vec3, vec4} from 'three/tsl';
import type {Camera, Node, Scene, Texture, Vector3} from 'three/webgpu';
import {atlasFrame} from '~demos/utils/atlasFrame';
import {GROW_IN, PATCHES_DRIFT, PATCHES_SCALE, PATCHES_SHADE, REPLANT, SHADOW_DARKNESS} from './Forest';
import {FLOWER_FRAMES, GRASS_FRAMES, LANTERN_FRAMES, UNDERGROWTH_SCALE, UNDERGROWTH_SQUARE, undergrowthScatters} from './places';
import {woodShade} from './woodShade';

/** a plant's foot is the middle of its bottom edge (`## gale-wood` in `assets-src/README.md`) */
const ON_FOOT = [0.5, 0.5, 0, 0.5] as const;

/** the painted plants have soft edges; cut at half, so that the depth test sorts them and nothing must be sorted */
const ALPHA_TEST = 0.5;

/** how far a plant reaches out of its foot: the widest plant, leaning, and its sway */
const EXTENT = 2;

/** the undergrowth stands out to about 210 m around the camera, in squares of `UNDERGROWTH_SQUARE`; the haze takes the rest */
const UNDERGROWTH_AREA = 420;

/** the scale a scatter gives a plant, from the lowest to the highest of its kind */
const [SCALE_LOW, SCALE_HIGH] = UNDERGROWTH_SCALE;

/** The kinds of plant, each with the frames its scatter picks and its height in metres from the lowest to the highest scale. */
const LOOKS = {
  grass: {frames: GRASS_FRAMES, low: 0.4, high: 0.75},
  flowers: {frames: FLOWER_FRAMES, low: 0.45, high: 0.75},
  lanterns: {frames: LANTERN_FRAMES, low: 1, high: 1.35},
} as const;

type Kind = keyof typeof LOOKS;

/**
 * the glow of a lantern: a warm amber over its own colour, at its own strength. Without a glow map the
 * whole sprite glows, stem included, so it stays low: at twice the strength the bell burns out into a
 * blot in the bloom and loses its ribs
 */
const LANTERN_GLOW = [1, 0.62, 0.25, 1] as const;

/**
 * cells of the dissolve noise across the quad of a plant; the trees' grain of 1.2 cells a metre would
 * take a flower away in one piece
 */
const DISSOLVE_CELLS = 5;

const UP = vec3(0, 1, 0) as unknown as Node<'vec3'>;

/**
 * The light of the wood on a plant: flat, as on the floor under it — `woodShade` with the normal facing
 * up, towards the sun of `woodSun`. A billboard has no normal of its own worth lighting by.
 */
const WoodLight = defineFeature({
  name: 'woodLight',
  uniforms: {woodSun: [0, 1, 0]},
  color: {
    order: ColorOrder.Light,
    transform: (color, {uniform}) =>
      vec4(woodShade(color.rgb as unknown as Node<'vec3'>, UP, uniform<'vec3'>('woodSun')), color.a) as unknown as Node<'vec4'>,
  },
});

/** four rows, so that the stem bends */
const BASE = gridBase({columns: 1, rows: 4});

/**
 * The kinds of plant under the shadows of `shadows`: upright on its foot, facing the camera, bent by the
 * wind at its top along the wind of the trees, growing in and out by dissolving, darkened by the shadow at
 * its foot as the floor is, and under the patches of light that drift over trees and floor.
 */
function plantKinds(shadows: GroundShadowMap) {
  const plant = [
    InstancePosition,
    AxisBillboardPlacement,
    QuadSize,
    AtlasFrame,
    TextureColor,
    WoodLight,
    wave({weight: 'top', axis: 'wind'}),
    Dissolve,
    groundShade(shadows),
    LightPatches,
  ] as const;
  return {
    /** a tuft of grass or a flower */
    plant: defineSprite({base: BASE, features: plant}),
    /** a lantern grows as a flower and glows; the bloom of the stage spreads its glow */
    lantern: defineSprite({base: BASE, features: [...plant, Emissive]}),
  };
}

type PlantApi = SpriteKindApiOf<ReturnType<typeof plantKinds>['plant']>;

/** One kind of plant: its field, the squares that plant it and the tile renderer the map lays them out with. */
interface Layer {
  readonly field: Pick<SpriteField<object>, 'setUniform' | 'update' | 'dispose'>;
  readonly squares: Pick<FieldSquares<SpriteField<object>>, 'replant' | 'dispose'>;
  readonly tiles: Map2DTileRenderer;
}

export interface UndergrowthOptions {
  /** `plants.json` */
  readonly atlas: TextureAtlas;
  /** `plants.webp` */
  readonly texture: Texture;
  /** the milliseconds of a frame the plants are planted in, shared with the trees */
  readonly budget: PlantingBudget;
  /** the scatter of the trees, which the plants grow under, around and away from */
  readonly trees: Scatter;
  /** the shadows of the trees, which darken every plant at its foot */
  readonly shadows: GroundShadowMap;
  /** the direction the wind blows on the ground, `(x, z)` */
  readonly windDirection: readonly [number, number];
}

/**
 * What grows under the trees: tufts of grass, strange flowers and lanterns that glow in the shade, one
 * `SpriteField` each, planted endlessly around the camera through one `Map2D` of three `FieldSquares`
 * under the page's budget, each from a `Scatter` of its own that follows the trees'. They grow in by
 * dissolving, are bent by the same wind along the same direction as the trees, so one gust front runs
 * through trees and grass alike, lie in the shadows of the trees and under their patches of light, and are
 * replanted with the trees.
 */
export class Undergrowth {
  readonly #map = new Map2D();
  readonly #layers: Record<Kind, Layer>;
  readonly #counts = {grass: 0, flowers: 0, lanterns: 0};
  readonly #windDirection: readonly [number, number];

  constructor(scene: Scene, {atlas, texture, budget, trees, shadows, windDirection}: UndergrowthOptions) {
    this.#windDirection = windDirection;
    // every frame of every kind looked up first, so a missing one names itself before anything is built
    const frameOf = new Map(
      Object.values(LOOKS).flatMap(({frames}) =>
        Object.keys(frames).map((name): [string, TextureAtlasFrame] => [name, atlasFrame(atlas, 'Undergrowth', name)]),
      ),
    );
    const kinds = plantKinds(shadows);
    const scatters = undergrowthScatters(trees);
    this.#map.tileWidth = this.#map.tileHeight = UNDERGROWTH_SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(UNDERGROWTH_AREA, UNDERGROWTH_AREA);

    const layer = <Api extends PlantApi>(
      kind: Kind,
      sprite: SpriteKind<Api>,
      more?: (plant: SpriteFieldHandle<Api>) => void,
    ): Layer => {
      const {low, high} = LOOKS[kind];
      const field = new SpriteField(sprite, {
        chunkSize: UNDERGROWTH_SQUARE,
        extent: EXTENT,
        textures: {colorMap: texture},
        alphaTest: ALPHA_TEST,
        baseArgs: ON_FOOT,
      });
      field.setUniform('dissolveScale', DISSOLVE_CELLS);
      field.setUniform('groundShadeDarkness', SHADOW_DARKNESS);
      field.setUniform('lightPatchesShade', PATCHES_SHADE);
      field.setUniform('lightPatchesScale', PATCHES_SCALE);
      scene.add(field);
      const squares = new FieldSquares(
        field,
        {scatter: scatters[kind]},
        {
          budget,
          growIn: GROW_IN,
          init: (plant, {species, scale}: ScatterPlace) => {
            const frame = frameOf.get(species)!;
            // the quad stands for the untrimmed frame, so it takes the shape of sourceSize
            const {w, h} = frame.data?.sourceSize ?? {w: frame.coords.width, h: frame.coords.height};
            const height = low + ((high - low) * (scale - SCALE_LOW)) / (SCALE_HIGH - SCALE_LOW);
            plant.setFrame(frame);
            plant.setSize((height * w) / h, height);
            more?.(plant);
            this.#counts[kind]++;
          },
          onFree: () => this.#counts[kind]--,
        },
      );
      const tiles = new Map2DTileRenderer(squares);
      this.#map.addTileRenderer(tiles);
      return {field, squares, tiles};
    };
    this.#layers = {
      grass: layer('grass', kinds.plant),
      flowers: layer('flowers', kinds.plant),
      lanterns: layer('lanterns', kinds.lantern, (lantern) => lantern.setEmission(...LANTERN_GLOW)),
    };
  }

  /** how many plants of each kind grow now */
  get counts(): Readonly<{grass: number; flowers: number; lanterns: number}> {
    return this.#counts;
  }

  /** Lays the squares of the plants out around `camera`; before the budget's update. */
  follow(camera: Camera): void {
    this.#map.centerX = camera.position.x;
    this.#map.centerY = camera.position.z;
    this.#map.update();
  }

  /**
   * Sways the plants in `wind`, drifts the patches of light over them, held still while `still`, and
   * uploads what was planted and written. Called before every frame, after the budget's update, `time` in
   * seconds.
   */
  update(time: number, wind: WindValues, still: boolean): void {
    for (const {field} of Object.values(this.#layers)) {
      field.setUniform('time', time);
      field.setUniform('lightPatchesSpeed', still ? 0 : PATCHES_DRIFT);
      field.setUniform('waveAmplitude', wind.amplitude);
      field.setUniform('waveFrequency', wind.frequency);
      field.setUniform('waveSpeed', wind.speed);
      field.setUniform('windDirection', ...this.#windDirection);
      field.update();
    }
  }

  /** Plants the undergrowth of `trees` in place of the plants of now, dissolving out from `from` as the trees do. */
  replant(trees: Scatter, from: {readonly x: number; readonly z: number}): void {
    const scatters = undergrowthScatters(trees);
    for (const kind of Object.keys(this.#layers) as Kind[]) {
      this.#layers[kind].squares.replant({scatter: scatters[kind]}, {...REPLANT, from});
    }
  }

  /** Lights the plants by the sun towards `towardsSun`, as the forest lights the floor. */
  setSun({x, y, z}: Readonly<Vector3>): void {
    for (const {field} of Object.values(this.#layers)) field.setUniform('woodSun', x, y, z);
  }

  /**
   * Releases what the undergrowth built: the squares before their tile renderers, the map and the fields,
   * so that no square pending or dissolving reaches a disposed field. The atlas and its texture stay the
   * caller's.
   */
  dispose(): void {
    const layers = Object.values(this.#layers);
    for (const {squares} of layers) squares.dispose();
    for (const {tiles} of layers) tiles.dispose();
    this.#map.dispose();
    for (const {field} of layers) field.dispose();
  }
}
