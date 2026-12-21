import {
  AtlasFrame,
  AxisBillboardPlacement,
  ColorOrder,
  defineFeature,
  defineSprite,
  Dissolve,
  Emissive,
  FieldSquares,
  gridBase,
  InstancePosition,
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
  wave,
} from '@spearwolf/twopoint5d';
import {vec3, vec4} from 'three/tsl';
import type {Camera, Node, Scene, Texture, Vector3} from 'three/webgpu';
import {atlasFrame} from '~demos/utils/atlasFrame';
import {GROW_IN, REPLANT} from './Forest';
import {FLOWER_FRAMES, GRASS_FRAMES, LANTERN_FRAMES, UNDERGROWTH_SQUARE, undergrowthScatters} from './places';
import {WIND_DIRECTION, type Wind} from './wind';
import {woodShade} from './woodShade';

/** a plant's foot is the middle of its bottom edge (`## gale-wood` in `assets-src/README.md`) */
const ON_FOOT = [0.5, 0.5, 0, 0.5] as const;

/** the painted plants have soft edges; cut at half, so that the depth test sorts them and nothing must be sorted */
const ALPHA_TEST = 0.5;

/** how far a plant reaches out of its foot: the widest plant, leaning, and its sway */
const EXTENT = 2;

/** the undergrowth stands out to about 210 m around the camera, in squares of `UNDERGROWTH_SQUARE`; the haze takes the rest */
const UNDERGROWTH_AREA = 420;

/** the scale a scatter gives a plant, from the lowest to the highest of its kind (`undergrowthScatters()`) */
const SCALE_LOW = 0.75;
const SCALE_SPAN = 0.5;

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

// upright on its foot, facing the camera, bent by the wind at its top along the wind of the trees, and
// growing in and out by dissolving; four rows so that the stem bends
const PLANT = [
  InstancePosition,
  AxisBillboardPlacement,
  QuadSize,
  AtlasFrame,
  TextureColor,
  WoodLight,
  wave({weight: 'top', axis: 'wind'}),
  Dissolve,
] as const;
const BASE = gridBase({columns: 1, rows: 4});

/** a tuft of grass or a flower */
const PlantSprite = defineSprite({base: BASE, features: PLANT});
/** a lantern grows as a flower and glows; the bloom of the stage spreads its glow */
const LanternSprite = defineSprite({base: BASE, features: [...PLANT, Emissive]});

type PlantApi = SpriteKindApiOf<typeof PlantSprite>;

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
}

/**
 * What grows under the trees: tufts of grass, strange flowers and lanterns that glow in the shade, one
 * `SpriteField` each, planted endlessly around the camera through one `Map2D` of three `FieldSquares`
 * under the page's budget, each from a `Scatter` of its own that follows the trees'. They grow in by
 * dissolving, are bent by the same wind along the same direction as the trees, so one gust front runs
 * through trees and grass alike, and are replanted with the trees.
 */
export class Undergrowth {
  readonly #map = new Map2D();
  readonly #layers: Record<Kind, Layer>;
  readonly #counts = {grass: 0, flowers: 0, lanterns: 0};

  constructor(scene: Scene, {atlas, texture, budget, trees}: UndergrowthOptions) {
    const scatters = undergrowthScatters(trees);
    this.#map.tileWidth = this.#map.tileHeight = UNDERGROWTH_SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(UNDERGROWTH_AREA, UNDERGROWTH_AREA);

    const layer = <Api extends PlantApi>(
      kind: Kind,
      sprite: SpriteKind<Api>,
      more?: (plant: SpriteFieldHandle<Api>) => void,
    ): Layer => {
      const {frames, low, high} = LOOKS[kind];
      // every frame of the kind looked up once, so a missing one names itself before anything is planted
      const frameOf = new Map<string, TextureAtlasFrame>(
        Object.keys(frames).map((name) => [name, atlasFrame(atlas, 'Undergrowth', name)]),
      );
      const field = new SpriteField(sprite, {
        chunkSize: UNDERGROWTH_SQUARE,
        extent: EXTENT,
        textures: {colorMap: texture},
        alphaTest: ALPHA_TEST,
        baseArgs: ON_FOOT,
      });
      field.setUniform('dissolveScale', DISSOLVE_CELLS);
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
            const height = low + ((high - low) * (scale - SCALE_LOW)) / SCALE_SPAN;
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
      grass: layer('grass', PlantSprite),
      flowers: layer('flowers', PlantSprite),
      lanterns: layer('lanterns', LanternSprite, (lantern) => lantern.setEmission(...LANTERN_GLOW)),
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

  /** Sways the plants in `wind` and uploads what was planted and written. Called before every frame, after the budget's update, `time` in seconds. */
  update(time: number, wind: Wind): void {
    for (const {field} of Object.values(this.#layers)) {
      field.setUniform('time', time);
      field.setUniform('waveAmplitude', wind.grassAmplitude);
      field.setUniform('waveFrequency', wind.frequency);
      field.setUniform('waveSpeed', wind.speed);
      field.setUniform('windDirection', ...WIND_DIRECTION);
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
