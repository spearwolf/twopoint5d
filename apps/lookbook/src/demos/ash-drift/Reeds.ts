import {
  AtlasFrame,
  AxisBillboardPlacement,
  bendByTracks,
  bendByWind,
  ColorOrder,
  defineFeature,
  defineSprite,
  FieldSquares,
  gridBase,
  type GroundTracks,
  InstancePosition,
  Map2D,
  Map2DTileRenderer,
  PlantingBudget,
  QuadSize,
  RectangularVisibilityArea,
  SpriteField,
  type TextureAtlas,
  TextureColor,
  Tint,
  type Wind,
} from '@spearwolf/twopoint5d';
import {
  cameraPosition,
  color,
  distance,
  float,
  mix,
  positionWorld,
  screenCoordinate,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec4,
} from 'three/tsl';
import type {Texture} from 'three/webgpu';
import {atlasFrame} from '../utils/atlasFrame';
import {REED_SQUARE, type Reed, reedsOf} from './lakeside';
import type {Light, N} from './light';

const FRAMES = [
  'reed-wide',
  'reed-cattail',
  'reed-plume',
  'reed-wide',
  'reed-tall',
  'reed-stalks',
  'reed-broken',
  'reed-cattail',
];
/** the side of the square around the bike reeds stand in, in metres */
const VIEW = 300;

/** The dry reeds: they part around wheels and claws, lie where something went, and rise again as its print fades. */
export class Reeds {
  readonly field;
  /** the metres before the eye the middle of the picture is kept clear of reeds, so that they frame what they would hide */
  readonly clear = uniform(3);
  readonly #budget = new PlantingBudget(3);
  readonly #map = new Map2D();
  readonly #squares;
  readonly #tiles;

  constructor(
    tracks: GroundTracks,
    wind: Wind,
    light: Light,
    weightsAt: (xz: N) => N,
    {atlas, texture}: {atlas: TextureAtlas; texture: Texture},
  ) {
    const Dusk = defineFeature({
      name: 'dusk',
      requires: ['instancePosition'],
      color: {
        order: ColorOrder.Light,
        transform: (paint: N, {attribute}: N) => {
          const foot: N = attribute('instancePosition');
          const ground: N = weightsAt(foot.xz);
          const rise: N = smoothstep(0.1, 1.7, positionWorld.y);
          const tone: N = mix(float(0.42), float(1.25), rise);
          const tint: N = color('#f4d8dc').mul(ground.x).add(color('#a8878f').mul(ground.y)).add(color('#c6c9ee').mul(ground.z));
          const lit: N = paint.rgb.mul(tint).mul(tone.add(light.lampOn(foot.xz).mul(1.6)));
          // the fire of the city stands behind the tips
          const fire: N = color('#ff5a62').mul(rise.mul(rise)).mul(paint.g).mul(0.55);
          // what stands right before the eye, or between it and the bike, is thinned out grain by grain
          const away: N = distance(cameraPosition, foot);
          const middle: N = smoothstep(0.42, 0.2, (screenUV as N).x.sub(0.5).abs());
          const near: N = smoothstep(1.8, 3.2, away).mul(mix(float(1), smoothstep(0.85, 1.05, away.div(this.clear)), middle));
          const grain: N = (screenCoordinate as N).xy.floor().dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract();
          const kept: N = smoothstep(grain, grain.add(0.001), near.mul(1.001));
          return vec4(light.haze(mix(lit.add(fire), lit.mul(0.3), light.reveal)), paint.a.mul(kept));
        },
      },
    } as never);
    const Reed = defineSprite({
      base: gridBase({columns: 1, rows: 5}),
      features: [
        InstancePosition,
        AxisBillboardPlacement,
        QuadSize,
        AtlasFrame,
        TextureColor,
        Tint,
        Dusk,
        // first out of the way of what comes, then into the wind: what lies flat catches none
        bendByTracks(tracks),
        bendByWind(wind, {weight: 'height', bend: [0.12, 0.7]}),
      ],
    });
    this.field = new SpriteField(Reed, {
      chunkSize: REED_SQUARE,
      extent: 3,
      baseArgs: [0.5, 0.5, 0, 0.5],
      textures: {colorMap: texture},
      uniforms: {windHeight: 2},
      alphaTest: 0.5,
    });
    const frames = FRAMES.map((name) => atlasFrame(atlas, 'Reeds', name));
    this.#squares = new FieldSquares(this.field, reedsOf, {
      budget: this.#budget,
      init: (sprite, place) => {
        const {height, luck} = place as Reed;
        const frame = frames[Math.floor(luck * 8 * 7.9) % frames.length]!;
        const tone = 0.75 + 0.45 * ((luck * 53) % 1);
        sprite.setFrame(frame);
        sprite.setSize((height * frame.coords.width) / frame.coords.height, height);
        sprite.setColorValues(tone, tone, tone, 1);
      },
    });
    this.#tiles = new Map2DTileRenderer(this.#squares);
    this.#map.tileWidth = this.#map.tileHeight = REED_SQUARE;
    this.#map.visibilitor = new RectangularVisibilityArea(VIEW, VIEW);
    this.#map.addTileRenderer(this.#tiles);
  }

  /** Whether every square around the bike is planted. */
  get settled(): boolean {
    return this.#budget.settled;
  }

  update(seconds: number, x: number, z: number): void {
    this.#map.centerX = x;
    this.#map.centerY = z;
    this.#map.update();
    this.#budget.update(seconds);
    this.field.update();
  }

  dispose(): void {
    this.#squares.dispose();
    this.#tiles.dispose();
    this.#map.dispose();
    this.field.removeFromParent();
    this.field.dispose();
  }
}
