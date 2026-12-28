import {
  AtlasFrame,
  AxisBillboardPlacement,
  bendByWind,
  ColorOrder,
  defineFeature,
  defineSprite,
  FieldSquares,
  gridBase,
  InstancePosition,
  Map2D,
  Map2DTileRenderer,
  MeshOrder,
  type PlantingBudget,
  QuadSize,
  RectangularVisibilityArea,
  SpriteField,
  type TextureAtlas,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {clamp, distance, cameraPosition, float, positionWorld, smoothstep, vec3, vec4} from 'three/tsl';
import type {Texture, Vector3} from 'three/webgpu';
import {atlasFrame} from '../utils/atlasFrame';
import type {Atmosphere, N} from './atmosphere';
import {type Flower, FLOWER_SQUARE, FLOWERS, flowersOf} from './places';
import type {Trail} from './Trail';

/** the height of each flower in metres at scale 1; they stand out of the grass, or nobody saw them */
const HEIGHTS: Readonly<Record<Flower, number>> = {
  lupine: 1.15,
  fireweed: 1.3,
  cotton: 0.95,
  harebell: 0.9,
  daisy: 0.95,
  poppy: 0.95,
  rye: 1.35,
};
const PICTURES = 2;
/** the side of the square around the rider flowers bloom in, in metres; they sink into the grass before its rim */
const FLOWER_VIEW = 460;

/**
 * The flowers between the grass: painted billboards on their foot. They bend in the same gusts and lean out of the
 * way of the same hooves as the blades, through a mesh stage of their own that reads the same nodes.
 */
export class Meadow {
  readonly field;
  readonly #map = new Map2D();
  readonly #squares;
  readonly #tiles;

  constructor(air: Atmosphere, trail: Trail, atlas: TextureAtlas, texture: Texture, budget: PlantingBudget) {
    const Tread = defineFeature({
      name: 'meadowTread',
      requires: ['instancePosition'],
      mesh: {
        order: MeshOrder.Offset,
        transform: (position: N, {attribute}: N) => {
          const foot: N = attribute('instancePosition');
          const rise = position.y.sub(foot.y).max(0);
          const tread: N = trail.at(foot.xz);
          const push = tread.xy.mul(0.9);
          // the farther up, the farther out, and lower by what the bend takes
          const bent = push.mul(rise).mul(rise.mul(0.75).add(0.35));
          const drop = bent
            .length()
            .mul(0.32)
            .add(rise.mul(clamp(tread.z, 0, 1)).mul(0.6));
          // beyond the reach of the eye a flower sinks into the grass and is never seen to pop
          const away = distance(cameraPosition, foot);
          const gone = rise.mul(smoothstep(120, 190, away).add(smoothstep(2.2, 0.8, away)));
          return position.add(vec3(bent.x, drop.negate().sub(gone), bent.y));
        },
      },
    } as never);
    const Light = defineFeature({
      name: 'meadowLight',
      requires: ['instancePosition'],
      color: {
        order: ColorOrder.Light,
        transform: (paint: N, {attribute}: N) => {
          const foot: N = attribute('instancePosition');
          const lit = air.sunAt(foot).mul(float(1).sub(air.riderShadeAt(positionWorld)));
          return vec4(air.haze(air.light(paint.rgb, lit), positionWorld), paint.a);
        },
      },
    } as never);
    const Plant = defineSprite({
      base: gridBase({columns: 1, rows: 4}),
      features: [
        InstancePosition,
        AxisBillboardPlacement,
        QuadSize,
        AtlasFrame,
        TextureColor,
        Tread,
        bendByWind(air.wind, {weight: 'height', bend: [0.1, 0.95]}),
        Light,
      ],
    });
    const field = new SpriteField(Plant, {
      chunkSize: FLOWER_SQUARE,
      extent: 2.6,
      baseArgs: [0.5, 0.5, 0, 0.5],
      textures: {colorMap: texture},
      alphaTest: 0.5,
    });
    const frames = new Map(
      FLOWERS.flatMap((flower) =>
        Array.from({length: PICTURES}, (_, i): [string, ReturnType<typeof atlasFrame>] => {
          const name = `${flower}-${i + 1}`;
          return [name, atlasFrame(atlas, 'Meadow', name)];
        }),
      ),
    );
    this.#squares = new FieldSquares(field, flowersOf, {
      budget,
      init: (plant, place) => {
        // the places are those of flowersOf(), handed on as they are
        const {flower, scale, yaw} = place as ReturnType<typeof flowersOf>[number];
        // a billboard has no use for its yaw but to pick the picture by
        const frame = frames.get(`${flower}-${1 + (Math.floor(yaw * 100) % PICTURES)}`)!;
        const height = HEIGHTS[flower] * scale;
        plant.setFrame(frame);
        plant.setSize((height * frame.coords.width) / frame.coords.height, height);
      },
    });
    this.#tiles = new Map2DTileRenderer(this.#squares);
    this.#map.tileWidth = this.#map.tileHeight = FLOWER_SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(FLOWER_VIEW, FLOWER_VIEW);
    this.#map.addTileRenderer(this.#tiles);
    // the height at which a flower bends in full
    field.setUniform('windHeight', 1.15);
    this.field = field;
  }

  /** Lays the squares of the flowers out around the rider; before the update of the budget. */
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
