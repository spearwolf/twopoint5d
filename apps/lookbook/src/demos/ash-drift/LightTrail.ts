import {
  ColorOrder,
  defineFeature,
  defineSprite,
  Emissive,
  FeatureSprites,
  InstancePosition,
  QuadBase,
  QuadSize,
  SegmentEnd,
  segmentPlacement,
  Tint,
} from '@spearwolf/twopoint5d';
import {cameraPosition, distance, positionWorld, smoothstep, vec4} from 'three/tsl';
import type {Vector3} from 'three/webgpu';
import {type N, VOLT} from './light';

/** A line that runs past the eye would fill the picture: it fades out before it gets there. */
const ShyOfTheEye = defineFeature({
  name: 'shyOfTheEye',
  color: {
    order: ColorOrder.Fade,
    transform: (paint: N) => vec4(paint.rgb, paint.a.mul(smoothstep(2.5, 7, distance(cameraPosition, positionWorld)))),
  },
} as never);

const Line = defineSprite({
  base: QuadBase,
  features: [InstancePosition, SegmentEnd, segmentPlacement({facing: 'camera'}), QuadSize, Tint, ShyOfTheEye, Emissive],
});

const SEGMENTS = 130;
const WAY = 0.45;
const SECONDS = 1.1;

/** The light the tail lamp draws into the air: two lines of segments, one from each end of the lamp, that thin out with their age. */
export class LightTrail {
  readonly sprites = new FeatureSprites(Line, {
    capacity: SEGMENTS * 2,
    transparent: true,
    depthWrite: false,
    attributeUsage: {dynamic: ['size', 'color']},
  });
  readonly #lines;
  #next = 0;
  #time = 0;

  constructor() {
    this.sprites.frustumCulled = false;
    this.#lines = [0, 1].map(() =>
      Array.from({length: SEGMENTS}, () => {
        const sprite = this.sprites.createSprite()!;
        sprite.setSize(0, 0);
        return {sprite, born: Number.NEGATIVE_INFINITY};
      }),
    );
  }

  /** Draws on from where the lamps were to where they are; `glow` is how bright they burn. */
  update(lamps: readonly Vector3[], glow: number, seconds: number): void {
    this.#time += seconds;
    let moved = false;
    this.#lines.forEach((line, i) => {
      const lamp = lamps[i]!;
      const {sprite, born} = line[this.#next]!;
      const long = Math.hypot(sprite.x - lamp.x, sprite.y - lamp.y, sprite.z - lamp.z);
      if (born === Number.NEGATIVE_INFINITY || long > 8) {
        // the first one, and after a leap: it starts anew where the lamp is
        sprite.setPosition(lamp.x, lamp.y, lamp.z);
        line[this.#next]!.born = this.#time;
      }
      sprite.setSegmentEnd(lamp.x, lamp.y, lamp.z);
      if (long > WAY) moved = true;
    });
    if (moved) {
      this.#next = (this.#next + 1) % SEGMENTS;
      this.#lines.forEach((line, i) => {
        const {x, y, z} = lamps[i]!;
        const segment = line[this.#next]!;
        segment.born = this.#time;
        segment.sprite.setPosition(x, y, z);
        segment.sprite.setSegmentEnd(x, y, z);
      });
    }
    for (const line of this.#lines) {
      for (const {sprite, born} of line) {
        const left = Math.max(0, 1 - (this.#time - born) / SECONDS);
        const thick = 0.042 * left ** 0.7 * glow;
        sprite.setSize(0, thick);
        sprite.setColorValues(VOLT.r, VOLT.g, VOLT.b, left * 0.9);
        sprite.setEmission(1, 1, 1, 0.9 * left);
      }
    }
    this.sprites.update();
  }

  dispose(): void {
    this.sprites.removeFromParent();
    this.sprites.dispose();
  }
}
