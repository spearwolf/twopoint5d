import {
  AtlasFrame,
  AxisBillboardPlacement,
  ColorOrder,
  defineFeature,
  defineSprite,
  FeatureSprites,
  InstancePosition,
  QuadBase,
  QuadSize,
  type SpriteOf,
  type TextureAtlas,
  TextureColor,
} from '@spearwolf/twopoint5d';
import {color, mix, positionWorld, smoothstep, vec3, vec4} from 'three/tsl';
import type {Texture, Vector3} from 'three/webgpu';
import {atlasFrame} from '../utils/atlasFrame';
import {SeededRandom} from '../utils/seededRandom';
import {type N, PALETTE} from './atmosphere';

/** the frames of `clouds.json`: towers and long banks */
const TOWERS = ['cloud-1', 'cloud-2', 'cloud-3', 'cloud-4'];
const BANKS = ['bank-1', 'bank-2', 'bank-3'];

/** the haze at the foot of a cloud and the sky it stands in */
const CloudAir = defineFeature({
  name: 'cloudAir',
  color: {
    order: ColorOrder.Light,
    transform: (paint: N) => {
      const low = smoothstep(900, 60, (positionWorld as N).y);
      return vec4(mix(paint.rgb.mul(vec3(1.05, 1.03, 1)), color(PALETTE.horizon), low.mul(0.8)), paint.a);
    },
  },
} as never);

const Cloud = defineSprite({
  base: QuadBase,
  features: [InstancePosition, AxisBillboardPlacement, QuadSize, AtlasFrame, TextureColor, CloudAir],
});

/** The painted cumulus around the horizon, a ring of upright billboards that turns with the wind, slowly enough that nobody sees it move. */
export class Clouds {
  readonly sprites;
  readonly #ring: {sprite: SpriteOf<typeof Cloud>; angle: number; away: number; foot: number}[] = [];

  constructor(atlas: TextureAtlas, texture: Texture) {
    const random = new SeededRandom(909);
    const wanted = [
      ...Array.from({length: 13}, () => ({
        names: BANKS,
        away: random.range(4300, 4700),
        width: random.range(1700, 2700),
        foot: random.range(120, 320),
      })),
      ...Array.from({length: 9}, () => ({
        names: TOWERS,
        away: random.range(3700, 4200),
        width: random.range(1200, 2100),
        foot: random.range(240, 420),
      })),
    ];
    const sprites = new FeatureSprites(Cloud, {
      capacity: wanted.length,
      baseArgs: [0.5, 0.5, 0, 0.5],
      textures: {colorMap: texture},
      transparent: true,
      depthWrite: false,
    });
    wanted.forEach(({names, away, width, foot}, i) => {
      const banks = names === BANKS;
      const count = banks ? 13 : 9;
      const nth = banks ? i : i - 13;
      const frame = atlasFrame(atlas, 'Clouds', names[Math.floor(random.next() * names.length)]!);
      const sprite = sprites.createSprite()!;
      sprite.setFrame(frame);
      sprite.setSize(width, (width * frame.coords.height) / frame.coords.width);
      this.#ring.push({sprite, angle: ((nth + random.range(-0.3, 0.3)) / count) * Math.PI * 2, away, foot});
    });
    // behind the land, before the dome
    sprites.renderOrder = -5;
    sprites.frustumCulled = false;
    this.sprites = sprites;
  }

  update(eye: Vector3, time: number): void {
    for (const {sprite, angle, away, foot} of this.#ring) {
      const now = angle + time * 0.0006;
      sprite.setPosition(eye.x + Math.sin(now) * away, foot, eye.z + Math.cos(now) * away);
    }
    this.sprites.update();
  }

  dispose(): void {
    this.sprites.removeFromParent();
    this.sprites.dispose();
  }
}
