import {
  defineSprite,
  FeatureSprites,
  type FeatureSpritesOf,
  FlatPlacement,
  InstancePosition,
  QuadBase,
  QuadSize,
  type SpriteOf,
  TextureColor,
  TexturedSpriteKind,
  type TileSet,
} from '@spearwolf/twopoint5d';
import {Group, type Texture} from 'three/webgpu';
import type {LayerImage} from './assets';

// no frame feature: a layer sprite shows its whole texture
const LayerKind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, TextureColor]});

type LayerSprite = SpriteOf<typeof LayerKind>;

const TILE = 64;
// side by side, enough copies for a window at least 5000 art pixels wide
const LAYER_COPIES = 6;

// the tile ids of tiles.png, row by row from 1; what each shows stands in assets-src/README.md
const STREET = 2;
const STREET_TAG = 3;
const WALL = 6;
const WALL_PIPES = 7;
const BEAM = {left: 9, middle: 10, right: 11} as const;
const SCAFFOLD = 12;
const CRATE = 13;
const CRATE_TAG = 14;
const FENCE = 15;
const SIGN = 16;

interface Layer {
  sprites: FeatureSpritesOf<typeof LayerKind>;
  copies: LayerSprite[];
  width: number;
  /** How far the layer moves with the camera: 0 stands still on the screen, 1 moves with the street. */
  scroll: number;
}

/** A layer: its image, how far its bottom edge lies above the street, and its pace. */
interface LayerPlan extends LayerImage {
  bottom: number;
  scroll: number;
}

export interface BackdropTextures {
  sky: LayerImage;
  skyline: LayerImage;
  streets: LayerImage;
  tiles: {tileSet: TileSet<unknown>; colorMap: Texture};
}

/**
 * The city the fight takes place in: three parallax layers — a sky in halftone, the towers, the streets
 * and their neon — and the street itself out of the tile set, with crates, a beam on scaffolds and a
 * fence behind the fighters.
 */
export class Backdrop extends Group {
  readonly #layers: Layer[];
  readonly #tiles: FeatureSpritesOf<typeof TexturedSpriteKind>;

  /** @param minX, maxX — the arena, in art pixels; the street runs this far and a screen beyond */
  constructor({sky, skyline, streets, tiles}: BackdropTextures, minX: number, maxX: number) {
    super();
    this.name = 'backdrop';

    const plans: LayerPlan[] = [
      {...sky, bottom: 0, scroll: 0.04},
      {...skyline, bottom: 90, scroll: 0.18},
      {...streets, bottom: -30, scroll: 0.5},
    ];
    this.#layers = plans.map(({texture, width, height, bottom, scroll}, i) => {
      const sprites = new FeatureSprites(LayerKind, {
        capacity: LAYER_COPIES,
        textures: {colorMap: texture},
        transparent: true,
      });
      sprites.name = `layer-${i}`;
      // back to front
      sprites.position.z = -30 + i;
      const copies: LayerSprite[] = [];
      for (let c = 0; c < LAYER_COPIES; c++) {
        const sprite = sprites.createSprite()!;
        sprite.setSize(width, height);
        sprite.setPosition(0, bottom + height / 2);
        copies.push(sprite);
      }
      this.add(sprites);
      return {sprites, copies, width, scroll};
    });

    this.#tiles = this.#buildStreet(tiles, minX, maxX);
    this.add(this.#tiles);
  }

  #buildStreet({tileSet, colorMap}: BackdropTextures['tiles'], minX: number, maxX: number) {
    const tiles = new FeatureSprites(TexturedSpriteKind, {capacity: 1024, textures: {colorMap}, transparent: true});
    tiles.name = 'street';
    tiles.position.z = -10;

    /** @param shade below 1 for what stands further back */
    const put = (tileId: number, left: number, bottom: number, shade = 1) => {
      const tile = tiles.createSprite()!;
      tile.setSize(TILE, TILE);
      tile.setFrame(tileSet.frame(tileId));
      // the sprite stands on its middle: from the bottom left corner to there
      tile.setPosition(left + TILE / 2, bottom + TILE / 2);
      tile.setColorValues(shade, shade, shade, 1);
    };

    // behind the fight: a beam on scaffolds at both sides, a fence between them
    const back = 0.6;
    for (let x = -5 * TILE; x < 5 * TILE; x += TILE) put(FENCE, x, 0, back);
    for (const [left, length] of [
      [minX + 6 * TILE, 7],
      [maxX - 14 * TILE, 8],
    ] as const) {
      const height = 4 * TILE;
      for (const pillar of [1, length - 2]) {
        for (let y = 0; y < height; y += TILE) put(SCAFFOLD, left + pillar * TILE, y, back);
      }
      // the beam fills the upper half of its tile
      for (let i = 0; i < length; i++) {
        put(i === 0 ? BEAM.left : i === length - 1 ? BEAM.right : BEAM.middle, left + i * TILE, height - TILE / 2, back);
      }
      put(SIGN, left + 3 * TILE, height + TILE / 2, 0.8);
      put(CRATE_TAG, left + 5 * TILE, height + TILE / 2, back);
    }

    // the street: the walkable top at y = 0, two rows of wall below, a screen and more beyond each end
    const from = Math.floor(minX / TILE) * TILE - 40 * TILE;
    const to = Math.ceil(maxX / TILE) * TILE + 40 * TILE;
    for (let x = from, i = 0; x < to; x += TILE, i++) {
      put(i % 7 === 3 ? STREET_TAG : STREET, x, -TILE);
      put(i % 5 === 1 ? WALL_PIPES : WALL, x, -2 * TILE);
    }

    // crates stacked at both ends of the arena, which the fighters do not pass
    for (const [column, height] of [
      [0, 4],
      [1, 2],
      [2, 1],
    ] as const) {
      for (let i = 0; i < height; i++) {
        const crate = (column + i) % 2 === 0 ? CRATE : CRATE_TAG;
        put(crate, minX + column * TILE, i * TILE);
        put(crate, maxX - (column + 1) * TILE, i * TILE);
      }
    }

    tiles.update();
    return tiles;
  }

  /** Moves each layer by its share of the camera, whole pixels only, its copies side by side. */
  update(cameraX: number, viewWidth: number): void {
    for (const {sprites, copies, width, scroll} of this.#layers) {
      // a point u of the layer shows at x = u + cameraX · (1 − scroll)
      const shift = Math.round(cameraX * (1 - scroll));
      const first = Math.floor((cameraX * scroll - viewWidth / 2) / width);
      for (let c = 0; c < copies.length; c++) {
        copies[c]!.x = shift + (first + c) * width + width / 2;
      }
      sprites.update();
    }
  }

  override dispose(): void {
    for (const {sprites} of this.#layers) sprites.dispose();
    this.#tiles.dispose();
    this.removeFromParent();
  }
}
