import {
  AtlasFrame,
  AxisBillboardPlacement,
  bendByWind,
  ColorOrder,
  defineFeature,
  defineSprite,
  FieldSquares,
  Flip,
  type GroundShadowMap,
  gridBase,
  InstancePosition,
  Map2D,
  Map2DTileRenderer,
  type PlantingBudget,
  QuadSize,
  RectangularVisibilityArea,
  Scatter,
  SpriteField,
  type TextureAtlas,
  TextureColor,
  type Wind,
} from '@spearwolf/twopoint5d';
import {cameraPosition, color, float, mix, modelWorldMatrix, positionWorld, smoothstep, vec3, vec4} from 'three/tsl';
import type {Texture, Vector3} from 'three/webgpu';
import {atlasFrame} from '../utils/atlasFrame';
import {type Ink, type N, PALETTE} from './ink';
import {fromRoad, heightAt} from './land';

/** the drawings of the atlas: how tall each stands, in metres, and how many of them there are against the others */
const PLANTS: Readonly<Record<string, readonly [tall: number, weight: number]>> = {
  'grass-1': [0.86, 6],
  'grass-2': [0.8, 6],
  'grass-3': [0.92, 5],
  'grass-4': [0.74, 6],
  'grass-5': [0.82, 6],
  'grass-6': [0.7, 6],
  thistle: [0.8, 0.5],
  reed: [1.0, 0.4],
  umbel: [0.95, 0.5],
  dock: [0.8, 0.3],
  teasel: [0.95, 0.4],
};
/** the side of a square of the field, and of the ground around the eye that has any */
const [SQUARE, VIEW] = [25, 200];

/** Where the grass grows: in patches, never on the road. The ground asks it as well, to be dark between the stalks. */
export const pasture = new Scatter({
  seed: 5,
  density: {
    scale: 26,
    octaves: 3,
    clearings: 0.34,
    fn: (x, z, density) => density * Math.min(1, Math.max(0, (fromRoad(x, z) - 3) / 4)),
  },
  spacing: [0.26, 1.8],
  scale: {range: [0.4, 1.4]},
  species: Object.fromEntries(Object.entries(PLANTS).map(([name, [, weight]]) => [name, weight])),
  heightAt,
});

/** Dead grass, standing: ink drawings on their foot, bent by the wind and dark where a shadow lies at their root. */
export class Weeds {
  readonly field;
  readonly #map = new Map2D();
  readonly #squares;
  readonly #tiles;

  constructor(
    ink: Ink,
    shadows: GroundShadowMap,
    {atlas, texture, budget, wind}: {atlas: TextureAtlas; texture: Texture; budget: PlantingBudget; wind: Wind},
  ) {
    // `groundShade(shadows)` darkens a sprite by the shadow at its foot in one word. This one draws the shadow in the
    // ink of the ground beside it, and leaves the height out where the page shows what that does
    const Inked = defineFeature({
      name: 'weedInk',
      requires: ['instancePosition'],
      color: {
        order: ColorOrder.Light,
        transform: (paint: N, {attribute}: N) => {
          const foot: N = modelWorldMatrix.mul(vec4(attribute('instancePosition'), 1));
          const shade = shadows.shadeAtPoint(vec3(foot.x, foot.y.mul(ink.grounded), foot.z));
          const rise = smoothstep(0.05, 0.6, positionWorld.y.sub(foot.y));
          const pale = mix(ink.ash, ink.bone, rise.mul(0.7).add(0.3));
          const lit = mix(color(PALETTE.ink), pale, smoothstep(0.08, 0.72, paint.g));
          const inked = mix(
            lit,
            mix(color(PALETTE.ink), color(PALETTE.dark), paint.g.mul(0.7)),
            smoothstep(0.25, 0.6, shade).mul(0.9),
          );
          // the smaller pictures of a mipmap wash the blades out: far off the alpha is raised again
          const away = cameraPosition.sub(foot.xyz).length();
          return vec4(ink.haze(inked, foot.xyz), paint.a.mul(mix(1, 2.4, smoothstep(6, 70, away))));
        },
      },
    } as never);
    // far off a tuft sinks into the ground, so none is seen to come or go
    const Sink = defineFeature({
      name: 'weedSink',
      requires: ['instancePosition'],
      mesh: {
        order: 900,
        transform: (position: N, {attribute}: N) => {
          const foot: N = attribute('instancePosition');
          const away = cameraPosition.xz.sub(foot.xz).length();
          const gone = float(1).sub(smoothstep(VIEW * 0.3, VIEW * 0.47, away));
          return vec3(position.x, foot.y.add(position.y.sub(foot.y).mul(gone)).sub(float(1).sub(gone).mul(0.1)), position.z);
        },
      },
    } as never);
    const Tufts = defineSprite({
      base: gridBase({columns: 1, rows: 4}),
      features: [
        InstancePosition,
        AxisBillboardPlacement,
        QuadSize,
        AtlasFrame,
        Flip,
        TextureColor,
        bendByWind(wind),
        Sink,
        Inked,
      ],
    });
    this.field = new SpriteField(Tufts, {
      chunkSize: SQUARE,
      extent: 1.6,
      baseArgs: [0.5, 0.5, 0, 0.5],
      textures: {colorMap: texture},
      alphaTest: 0.42,
    });
    const frames = new Map(Object.keys(PLANTS).map((name) => [name, atlasFrame(atlas, 'Weeds', name)]));
    this.#squares = new FieldSquares(
      this.field,
      {scatter: pasture},
      {
        budget,
        init: (tuft, place) => {
          const {species, scale = 1} = place as {species?: string; scale?: number};
          const frame = frames.get(species!)!;
          const height = PLANTS[species!]![0] * scale;
          tuft.setFrame(frame);
          // no two alike: some look the other way, some are squat, some lanky
          const chance = Math.abs(Math.sin(place.x * 12.9898 + place.z * 78.233) * 43758.5453) % 1;
          tuft.setFlip(chance < 0.36 ? 1 : 0, 0);
          tuft.setSize(((height * frame.coords.width) / frame.coords.height) * (0.75 + ((chance * 7) % 1) * 0.65), height);
          tuft.y -= 0.07 * height;
        },
      },
    );
    this.#tiles = new Map2DTileRenderer(this.#squares);
    this.#map.tileWidth = this.#map.tileHeight = SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(VIEW, VIEW);
    this.#map.addTileRenderer(this.#tiles);
  }

  /** Lays the squares out around the eye; before the update of the budget. */
  follow({x, z}: Readonly<Vector3>): void {
    this.#map.centerX = x;
    this.#map.centerY = z;
    this.#map.update();
  }

  dispose(): void {
    this.#squares.dispose();
    this.#tiles.dispose();
    this.#map.dispose();
    this.field.dispose();
  }
}
