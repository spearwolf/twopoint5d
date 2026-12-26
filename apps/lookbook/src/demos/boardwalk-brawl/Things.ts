import {
  FeatureSprites,
  type FeatureSpritesOf,
  type TextureAtlas,
  type TexturedSprite,
  TexturedSpriteKind,
} from '@spearwolf/twopoint5d';
import type {Color, Texture} from 'three/webgpu';
import {ORDER} from './Backdrop';
import type {Box} from './boxes';
import {zOf} from './Figure';
import type {PierLevel} from './PierLevel';
import {BREAKABLES, type BreakablePlace, MACHINE, MONITORS} from './pierScript';

type TexturedSprites = FeatureSpritesOf<typeof TexturedSpriteKind>;

export interface Thing {
  readonly kind: 'crate' | 'barrel' | 'snack' | 'machine' | 'monitor';
  readonly along: number;
  readonly deep: number;
  readonly x: number;
  /** the line it stands on, in the picture */
  readonly y: number;
  readonly box: Box;
  readonly sprite: TexturedSprite;
  readonly holdsSnack: boolean;
}

const HEIGHTS = {crate: 96, barrel: 122, snack: 76, machine: 400, monitor: 330} as const;
const FRAMES = {crate: 'crate', barrel: 'barrel', snack: 'corndog', machine: 'machine', monitor: 'tv'} as const;
const MOST_SHADOWS = 48;

export interface Shade {
  readonly x: number;
  /** the point of the deck under it */
  readonly y: number;
  readonly width: number;
  /** from 1 on the deck to 0 high above it */
  readonly strength: number;
}

/** What stands on the deck and the shadows of everything on it. */
export class Things {
  readonly sprites: TexturedSprites;
  readonly shadows: TexturedSprites;
  readonly all: Thing[] = [];

  readonly #level: PierLevel;
  readonly #atlas: TextureAtlas<unknown>;
  readonly #shades: TexturedSprite[] = [];

  constructor(level: PierLevel, atlas: TextureAtlas<unknown>, colorMap: Texture) {
    this.#level = level;
    this.#atlas = atlas;
    const material = {textures: {colorMap}, transparent: true} as const;
    this.sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 40, ...material, depthWrite: true, alphaTest: 0.3});
    this.sprites.renderOrder = ORDER.things;
    this.shadows = new FeatureSprites(TexturedSpriteKind, {
      capacity: MOST_SHADOWS,
      attributeUsage: {dynamic: ['size', 'color']},
      ...material,
      depthWrite: false,
    });
    this.shadows.renderOrder = ORDER.shadows;
    for (let i = 0; i < MOST_SHADOWS; i++) {
      const shade = this.shadows.createSprite();
      if (shade == null) break;
      shade.setFrame(this.#frame('shadow'));
      this.#shades.push(shade);
    }
  }

  /** Everything back in its place. */
  reset(): void {
    for (const thing of [...this.all]) this.remove(thing);
    for (const along of MONITORS) this.#add('monitor', along, 222);
    for (const {frame, along, deep, snack} of BREAKABLES) this.#add(frame, along, deep, snack);
    this.#add('machine', MACHINE.along, MACHINE.deep);
  }

  remove(thing: Thing): void {
    const index = this.all.indexOf(thing);
    if (index < 0) return;
    this.all.splice(index, 1);
    this.sprites.freeSprite(thing.sprite);
  }

  dropSnack({along, deep}: BreakablePlace | Thing): void {
    this.#add('snack', along, deep);
  }

  update(now: number, shades: readonly Shade[], light: Color): void {
    for (const thing of this.all) {
      thing.sprite.setColor(light, 1);
      if (thing.kind === 'snack') {
        thing.sprite.setPosition(thing.x, thing.y + 40 + Math.sin(now * 4) * 5);
        thing.sprite.rotation = Math.sin(now * 2.6) * 0.14;
      }
    }
    this.sprites.geometry?.touch('color');
    this.sprites.update();

    this.#shades.forEach((sprite, i) => {
      const shade = shades[i];
      if (shade == null) {
        sprite.setSize(0, 0);
        return;
      }
      const size = shade.width * (0.65 + 0.35 * shade.strength);
      sprite.setSize(size, size * 0.27);
      sprite.setPosition(shade.x, shade.y + 2, 0);
      sprite.setColorValues(1, 1, 1, 0.25 + 0.5 * shade.strength);
    });
    this.shadows.update();
  }

  dispose(): void {
    this.sprites.dispose();
    this.shadows.dispose();
  }

  #frame(name: string) {
    const frame = this.#atlas.frame(name);
    if (frame == null) throw new Error(`Things: the atlas "props" has no frame "${name}"`);
    return frame as Parameters<TexturedSprite['setFrame']>[0];
  }

  #add(kind: Thing['kind'], along: number, deep: number, holdsSnack = false): void {
    const sprite = this.sprites.createSprite();
    if (sprite == null) throw new Error('Things: no room for another one');
    const frame = this.#frame(FRAMES[kind]);
    const height = HEIGHTS[kind];
    const width = (height * frame.coords.width) / frame.coords.height;
    const x = this.#level.xOf(along, deep);
    const y = (this.#level.deckAt(along, deep) ?? 0) + deep;
    sprite.setFrame(frame);
    sprite.setSize(width, height);
    sprite.setPosition(x, y + height / 2, zOf(deep));
    sprite.rotation = 0;
    this.all.push({
      kind,
      along,
      deep,
      x,
      y,
      box: {left: -width / 2, right: width / 2, bottom: 0, top: height},
      sprite,
      holdsSnack,
    });
  }
}
