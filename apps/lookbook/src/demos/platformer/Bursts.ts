import {
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  type FeatureSpritesOf,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  type SpriteOf,
  type TextureAtlas,
  TextureColor,
  type TextureAtlasFrame,
  Visible,
} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';
import {atlasFrame} from '~demos/utils/atlasFrame';

const BurstKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Visible],
});

/** The bursts of the atlas: their frames, and how long each stays, in seconds. */
const BURSTS = {
  burst: {frames: ['burst-0', 'burst-1', 'burst-2', 'burst-3'], frameTime: 0.055},
  dust: {frames: ['dust-0', 'dust-1', 'dust-2'], frameTime: 0.07},
} as const;

export type BurstName = keyof typeof BURSTS;

interface Burst {
  sprite: SpriteOf<typeof BurstKind>;
  name: BurstName;
  start: number;
  /** The frame it shows, -1 for none: the slot is free. */
  shown: number;
}

const CAPACITY = 12;

/** The stars of a strike that lands and the dust of a landing, drawn as a comic draws them. */
export class Bursts {
  readonly sprites: FeatureSpritesOf<typeof BurstKind>;
  #bursts: Burst[] = [];
  #frames: Record<BurstName, TextureAtlasFrame[]>;
  #next = 0;

  constructor({atlas, colorMap}: {atlas: TextureAtlas; colorMap: Texture}) {
    this.sprites = new FeatureSprites(BurstKind, {
      capacity: CAPACITY,
      textures: {colorMap},
      transparent: true,
      // a burst changes its frame every few hundredths of a second: these go up with every update()
      attributeUsage: {dynamic: ['quadSize', 'texCoords', 'visible']},
    });
    const frames = (name: BurstName) => BURSTS[name].frames.map((frame) => atlasFrame(atlas, 'Bursts', frame));
    this.#frames = {burst: frames('burst'), dust: frames('dust')};
    for (let i = 0; i < CAPACITY; i++) {
      const sprite = this.sprites.createSprite()!;
      sprite.setFrame(this.#frames.burst[0]!);
      sprite.visible = 0;
      this.#bursts.push({sprite, name: 'burst', start: 0, shown: -1});
    }
  }

  /** One more, with its middle at `x`, `y`; the oldest gives way when all are in use. */
  add(name: BurstName, x: number, y: number, now: number): void {
    const burst = this.#bursts[this.#next]!;
    this.#next = (this.#next + 1) % CAPACITY;
    burst.name = name;
    burst.start = now;
    burst.shown = -1;
    burst.sprite.setPosition(Math.round(x), Math.round(y));
  }

  update(now: number): void {
    for (const burst of this.#bursts) {
      const {sprite, name, start, shown} = burst;
      const frames = this.#frames[name];
      const frame = start === 0 ? -1 : Math.floor((now - start) / BURSTS[name].frameTime);
      const next = frame < frames.length ? frame : -1;
      if (next === shown) continue;
      burst.shown = next;
      sprite.visible = next < 0 ? 0 : 1;
      if (next >= 0) {
        const {width, height} = frames[next]!.coords;
        sprite.setSize(width, height);
        sprite.setFrame(frames[next]!);
      }
    }
    this.sprites.update();
  }

  dispose(): void {
    this.sprites.dispose();
  }
}
