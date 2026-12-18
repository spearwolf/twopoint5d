import {
  AtlasFrame,
  AxisBillboardPlacement,
  ColorOrder,
  defineFeature,
  defineSprite,
  Dissolve,
  Emissive,
  FeatureSprites,
  FeatureSpritesMaterial,
  gridBase,
  InstancePosition,
  QuadSize,
  type SpriteKind,
  type SpriteKindApiOf,
  type TextureAtlas,
  type TextureAtlasFrame,
  TextureColor,
  wave,
} from '@spearwolf/twopoint5d';
import {vec3, vec4} from 'three/tsl';
import {Group, type Node, type Scene, Sphere, type Texture, Vector3} from 'three/webgpu';
import {atlasFrame} from '~demos/utils/atlasFrame';
import {SeededRandom} from '~demos/utils/seededRandom';
import {WIND_DIRECTION} from './Forest';
import type {Place, Undergrowth as Planted} from './plant';
import type {Wind} from './wind';
import {woodShade} from './woodShade';

/** the side of a chunk of plants, in metres: the chunks of the trees */
const CHUNK_SIZE = 120;

/** a plant's foot is the middle of its bottom edge (`## gale-wood` in `assets-src/README.md`) */
const ON_FOOT = [0.5, 0.5, 0, 0.5] as const;

/** the painted plants have soft edges; cut at half, so that the depth test sorts them and nothing must be sorted */
const ALPHA_TEST = 0.5;

/**
 * The frames of each kind of plant with their shares, and its height in metres, picked at random in
 * between. The pale plume of `grass-2` is twice as wide as tall and would whiten the floor at a third.
 */
const GRASS = {frames: {'grass-0': 0.45, 'grass-1': 0.4, 'grass-2': 0.15}, low: 0.4, high: 0.75} as const;
const FLOWERS = {frames: {'flower-0': 1, 'flower-1': 1, 'flower-2': 1, 'flower-3': 1}, low: 0.45, high: 0.75} as const;
const LANTERNS = {frames: {'lantern-0': 1, 'lantern-1': 1}, low: 1, high: 1.35} as const;

/** A kind of plant: its frames, each with its share, and its heights. */
interface PlantLook {
  readonly frames: Readonly<Record<string, number>>;
  readonly low: number;
  readonly high: number;
}

/** The frames of a kind out of the atlas, each with its share of the whole. */
interface Frames {
  readonly frames: readonly TextureAtlasFrame[];
  readonly shares: readonly number[];
}

/** how far a chunk's plants reach out of the disc around their feet: the widest plant, leaning, and its sway */
const REACH = 2;

/** the glow of a lantern: a warm amber over its own colour, twice as strong */
const LANTERN_GLOW = [1, 0.62, 0.25, 2] as const;

/**
 * cells of the dissolve noise across the quad of a flower; the trees' grain of 1.2 cells a metre would
 * take a flower away in one piece
 */
const DISSOLVE_CELLS = 5;

/** the seed of the frames and heights, the same at every planting, so the grass that stays stays as it was */
const SEED = 1218;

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

// upright on its foot, facing the camera, bent by the wind at its top along the wind of the trees; four rows
// so that the stem bends
const PLANT = [
  InstancePosition,
  AxisBillboardPlacement,
  QuadSize,
  AtlasFrame,
  TextureColor,
  WoodLight,
  wave({weight: 'top', axis: 'wind'}),
] as const;
const BASE = gridBase({columns: 1, rows: 4});

const GrassSprite = defineSprite({base: BASE, features: PLANT});
/** a flower grows in and out with the trees */
const FlowerSprite = defineSprite({base: BASE, features: [...PLANT, Dissolve]});
/** a lantern grows as a flower and glows; the bloom of the stage spreads its glow */
const LanternSprite = defineSprite({base: BASE, features: [...PLANT, Dissolve, Emissive]});

type GrassApi = SpriteKindApiOf<typeof GrassSprite>;
type FlowerApi = SpriteKindApiOf<typeof FlowerSprite>;
type LanternApi = SpriteKindApiOf<typeof LanternSprite>;

/** What the flowers and the lanterns grow in step with: the forest, which dissolves them as it dissolves its trees. */
export interface Growth {
  /** whether nothing dissolves now */
  readonly settled: boolean;
  /** the dissolve of a plant standing at `(x, z)` now */
  dissolveAt(x: number, z: number): number;
}

export interface UndergrowthAssets {
  /** `plants.json` */
  atlas: TextureAtlas;
  /** `plants.webp` */
  texture: Texture;
}

/** A flower or a lantern, where it stands, to dissolve. */
interface Bloom {
  readonly x: number;
  readonly z: number;
  readonly sprite: {dissolve: number};
}

/**
 * Builds the chunks of `places` in squares of {@link CHUNK_SIZE}, one `FeatureSprites` each sharing
 * `material`, with a bounding sphere around its plants so that three.js leaves the squares out of view.
 */
function chunksOf<Api extends GrassApi>(
  kind: SpriteKind<Api>,
  material: FeatureSpritesMaterial<Api>,
  places: readonly Place[],
  plant: (sprite: Api, place: Place) => void,
): FeatureSprites<Api>[] {
  const squares = new Map<string, Place[]>();
  for (const place of places) {
    const key = `${Math.floor(place.x / CHUNK_SIZE)},${Math.floor(place.z / CHUNK_SIZE)}`;
    squares.get(key)?.push(place) ?? squares.set(key, [place]);
  }
  return [...squares.values()].map((square) => {
    const chunk = new FeatureSprites(kind, {
      capacity: square.length,
      material,
      baseArgs: ON_FOOT,
      // the plants stand still: their places go up with them, and never again
      attributeUsage: {static: ['position']},
    });
    for (const place of square) plant(chunk.createSprite()!, place);
    chunk.update();
    const sphere = new Sphere().setFromPoints(square.map(({x, z}) => new Vector3(x, 0, z)));
    sphere.radius += REACH;
    chunk.geometry!.boundingSphere = sphere;
    chunk.frustumCulled = true;
    return chunk;
  });
}

/**
 * What grows under the trees: tufts of grass, strange flowers and lanterns that glow in the shade, as
 * sprites in chunks like the trees, bent by the same wind along the same direction, so that one gust
 * front runs through trees and grass alike. The flowers and the lanterns grow in and out with the trees
 * (`Growth`); the grass stays, and only moves off the trunks of a new planting while no tree stands.
 */
export class Undergrowth {
  readonly #group = new Group();
  readonly #grassLook: FeatureSpritesMaterial<GrassApi>;
  readonly #flowerLook: FeatureSpritesMaterial<FlowerApi>;
  readonly #lanternLook: FeatureSpritesMaterial<LanternApi>;
  readonly #frames: Record<'grass' | 'flowers' | 'lanterns', Frames>;
  #grass: FeatureSprites<GrassApi>[] = [];
  /** the chunks of the flowers and the lanterns, uploaded while they dissolve */
  #blooming: (FeatureSprites<FlowerApi> | FeatureSprites<LanternApi>)[] = [];
  #blooms: Bloom[] = [];
  /** whether the last update wrote the dissolve: a planting moves until the update after it settled */
  #growing = true;
  #counts = {grass: 0, flowers: 0, lanterns: 0};

  constructor(scene: Scene, {atlas, texture}: UndergrowthAssets, places: Planted) {
    const frames = ({frames}: PlantLook): Frames => {
      const total = Object.values(frames).reduce((sum, share) => sum + share, 0);
      return {
        frames: Object.keys(frames).map((name) => atlasFrame(atlas, 'Undergrowth', name)),
        shares: Object.values(frames).map((share) => share / total),
      };
    };
    this.#frames = {grass: frames(GRASS), flowers: frames(FLOWERS), lanterns: frames(LANTERNS)};

    const look = <Api extends GrassApi>(kind: SpriteKind<Api>): FeatureSpritesMaterial<Api> => {
      const material = new FeatureSpritesMaterial(kind, {textures: {colorMap: texture}, alphaTest: ALPHA_TEST});
      material.setUniform('windDirection', ...WIND_DIRECTION);
      return material;
    };
    this.#grassLook = look(GrassSprite);
    this.#flowerLook = look(FlowerSprite);
    this.#lanternLook = look(LanternSprite);
    for (const material of [this.#flowerLook, this.#lanternLook]) material.setUniform('dissolveScale', DISSOLVE_CELLS);

    scene.add(this.#group);
    this.#plant(places);
  }

  /** Lights the plants by the sun towards `towardsSun`, as the forest lights the floor. */
  setSun({x, y, z}: Readonly<Vector3>): void {
    for (const look of this.#looks) look.setUniform('woodSun', x, y, z);
  }

  get #looks() {
    return [this.#grassLook, this.#flowerLook, this.#lanternLook] as const;
  }

  /** how many plants of each kind grow now */
  get counts(): Readonly<{grass: number; flowers: number; lanterns: number}> {
    return this.#counts;
  }

  /**
   * Sways the plants in `wind` and dissolves the flowers and lanterns as `growth` says. Called before every
   * frame, after the forest's update, `time` in seconds.
   */
  update(wind: Wind, time: number, growth: Growth): void {
    for (const look of this.#looks) {
      look.setUniform('time', time);
      look.setUniform('waveAmplitude', wind.grassAmplitude);
      look.setUniform('waveFrequency', wind.frequency);
      look.setUniform('waveSpeed', wind.speed);
    }
    const growing = !growth.settled;
    // the update after the planting settled still writes, so that every flower ends whole
    if (!growing && !this.#growing) return;
    this.#growing = growing;
    for (const {x, z, sprite} of this.#blooms) sprite.dissolve = growth.dissolveAt(x, z);
    for (const chunk of this.#blooming) chunk.update();
  }

  /** Plants `places` in place of the plants of now, at once: the flowers and lanterns dissolved, to grow in with the trees. */
  replant(places: Planted): void {
    this.#uproot();
    this.#plant(places);
  }

  #plant({grass, flowers, lanterns}: Planted): void {
    const random = new SeededRandom(SEED);
    const sized = (sprite: GrassApi, {frames, shares}: Frames, {low, high}: PlantLook, {x, z}: Place) => {
      let draw = random.next();
      let k = 0;
      while (k < frames.length - 1 && draw >= shares[k]!) draw -= shares[k++]!;
      const frame = frames[k]!;
      // the quad stands for the untrimmed frame, so it takes the shape of sourceSize
      const {w, h} = frame.data?.sourceSize ?? {w: frame.coords.width, h: frame.coords.height};
      const height = random.range(low, high);
      sprite.setFrame(frame);
      sprite.setSize((height * w) / h, height);
      sprite.setPosition(x, 0, z);
    };

    this.#grass = chunksOf(GrassSprite, this.#grassLook, grass, (sprite, place) =>
      sized(sprite, this.#frames.grass, GRASS, place),
    );
    const flowerChunks = chunksOf(FlowerSprite, this.#flowerLook, flowers, (sprite, place) => {
      sized(sprite, this.#frames.flowers, FLOWERS, place);
      sprite.dissolve = 1;
      this.#blooms.push({...place, sprite});
    });
    const lanternChunks = chunksOf(LanternSprite, this.#lanternLook, lanterns, (sprite, place) => {
      sized(sprite, this.#frames.lanterns, LANTERNS, place);
      sprite.dissolve = 1;
      sprite.setEmission(...LANTERN_GLOW);
      this.#blooms.push({...place, sprite});
    });
    this.#blooming = [...flowerChunks, ...lanternChunks];
    this.#group.add(...this.#grass, ...this.#blooming);
    this.#growing = true;
    this.#counts = {grass: grass.length, flowers: flowers.length, lanterns: lanterns.length};
  }

  #uproot(): void {
    for (const chunk of [...this.#grass, ...this.#blooming]) {
      chunk.removeFromParent();
      chunk.dispose();
    }
    this.#grass = [];
    this.#blooming = [];
    this.#blooms = [];
  }

  /** Releases what the undergrowth built; the atlas and its texture stay the caller's. */
  dispose(): void {
    this.#uproot();
    this.#group.removeFromParent();
    for (const look of this.#looks) look.dispose();
  }
}
