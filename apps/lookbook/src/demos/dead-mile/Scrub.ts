import {
  AtlasFrame,
  AxisBillboardPlacement,
  ColorOrder,
  defineFeature,
  defineSprite,
  FieldSquares,
  Flip,
  InstancePosition,
  Map2D,
  Map2DTileRenderer,
  type PlantingBudget,
  QuadBase,
  QuadSize,
  RectangularVisibilityArea,
  Scatter,
  ShadowPass,
  SpriteField,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {cameraPosition, mix, normalize, positionWorld, smoothstep, uv, vec4} from 'three/tsl';
import {atlasFrame} from '../utils/atlasFrame';
import type {Picture} from './assets';
import {ASPHALT, offRoad} from './highways';
import {type Look, type N, SUN_WAY} from './look';

/** the side of a square of plants, and of the square around the car they grow in, in metres */
const [SQUARE, VIEW] = [80, 400];

/** each plant with its height in metres and how often it is met */
const PLANTS: Readonly<Record<string, readonly [height: number, share: number]>> = {
  'tuft-1': [0.75, 6],
  'tuft-2': [0.55, 7],
  'bush-1': [1.0, 3],
  'bush-2': [1.7, 2],
  'bush-3': [0.85, 3],
  'bush-4': [1.9, 1.5],
  'rocks-1': [0.8, 1.6],
  'rocks-2': [1.3, 0.8],
  cactus: [2.7, 0.5],
  tree: [4.2, 0.5],
  tumbleweed: [0.8, 0.7],
  post: [1.5, 0.5],
};

/**
 * What grows by the hundred: painted cut-outs in a `SpriteField`, planted by `FieldSquares` out of the budget the wrecks
 * are made under. The two take turns, so neither has to know of the other.
 */
export class Scrub {
  readonly field;
  readonly #map = new Map2D();
  readonly #squares;
  readonly #tiles;

  constructor(look: Look, {atlas, texture}: Picture, budget: PlantingBudget, seed: number) {
    const Dusk = defineFeature({
      name: 'scrubDusk',
      color: {
        order: ColorOrder.Light,
        transform: (paint: N) => {
          const away: N = (positionWorld as N).sub(cameraPosition);
          // darker at the foot, and gone in the haze like everything else
          const lit = paint.rgb.mul(mix(0.5, 1.12, smoothstep(0, 0.35, (uv() as N).y)));
          return vec4(mix(lit, look.airAt(normalize(away)), smoothstep(60, 460, away.length()).pow(1.25).mul(0.94)), paint.a);
        },
      },
    } as never);
    const Plant = defineSprite({
      base: QuadBase,
      features: [InstancePosition, AxisBillboardPlacement, QuadSize, Flip, AtlasFrame, TextureColor, Dusk],
    });
    this.field = new SpriteField(Plant, {
      chunkSize: SQUARE,
      extent: 26, // a tree and the shadow it throws under so low a sun
      baseArgs: [0.5, 0.5, 0, 0.5],
      textures: {colorMap: texture},
      uniforms: {shadowColor: [0.05, 0.02, 0.01, 0.5]},
      passes: [ShadowPass],
      alphaTest: 0.45,
      fog: false,
    });
    this.field.setUniform('shadowLight', SUN_WAY.x, SUN_WAY.y, SUN_WAY.z, 0);
    this.field.setUniform('groundPlane', 0, 1, 0, 0.02);
    const names = Object.keys(PLANTS);
    const frames = new Map(names.map((name) => [name, atlasFrame(atlas, 'Scrub', name)]));
    const scatter = new Scatter({
      seed,
      spacing: [3.4, 12],
      density: {scale: 55, octaves: 2, clearings: 0.2, fn: (x, z, density) => (offRoad(x, z) < ASPHALT + 1 ? 0 : density)},
      species: Object.fromEntries(names.map((name) => [name, PLANTS[name]![1]])),
      scale: {range: [0.75, 1.3]},
    });
    this.#squares = new FieldSquares(
      this.field,
      {scatter},
      {
        budget,
        init: (plant, {species, scale = 1, yaw = 0}) => {
          const frame = frames.get(species!)!;
          const height = PLANTS[species!]![0] * scale;
          plant.setFrame(frame);
          plant.setSize((height * frame.coords.width) / frame.coords.height, height);
          plant.setFlip(yaw % 0.2 > 0.1 ? 1 : 0, 0);
        },
      },
    );
    this.#tiles = new Map2DTileRenderer(this.#squares);
    this.#map.tileWidth = this.#map.tileHeight = SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(VIEW, VIEW);
    this.#map.addTileRenderer(this.#tiles);
  }

  follow(x: number, z: number): void {
    this.#map.centerX = x;
    this.#map.centerY = z;
    this.#map.update();
  }

  dispose(): void {
    this.#squares.dispose();
    this.#tiles.dispose();
    this.#map.dispose();
    this.field.removeFromParent();
    this.field.dispose();
  }
}
