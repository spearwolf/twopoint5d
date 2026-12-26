import {
  CameraBasedVisibility,
  Map2D,
  Map2DTileRenderer,
  type TileSet,
  TileSprites,
  TileSpritesFactory,
  TileSpritesGeometry,
  TileSpritesMaterial,
} from '@spearwolf/twopoint5d';
import {uniform, vec4} from 'three/tsl';
import {type Camera, Color, type Texture} from 'three/webgpu';
import type {PierLevel} from './PierLevel';

/** room for the widest view, backed off, on a screen as tall as it is wide */
const MOST_TILES = 1400;

/** The pier itself, on the plane of the game: a tile map that draws what `PierLevel` answers. */
export class PierMap {
  readonly node = new Map2D();

  readonly #renderer: Map2DTileRenderer;
  readonly #tiles: TileSprites;
  readonly #light = uniform(new Color('#ffffff'));

  constructor(level: PierLevel, tileSet: TileSet<unknown>, colorMap: Texture, camera: Camera, renderOrder: number) {
    const material = new TileSpritesMaterial({colorMap});
    // drawn in its turn between the layers behind it and the figures on it
    material.transparent = true;
    material.depthWrite = false;
    // the light of the hour, over the colour the material samples by itself
    const painted = vec4(material.colorNode as ReturnType<typeof vec4>);
    material.colorNode = vec4(painted.rgb.mul(this.#light), painted.a);
    this.#tiles = new TileSprites(new TileSpritesGeometry(MOST_TILES), material);
    this.#tiles.renderOrder = renderOrder;
    this.#renderer = new Map2DTileRenderer(new TileSpritesFactory(this.#tiles, tileSet, level));

    const {node} = this;
    node.rotation.x = Math.PI / 2;
    node.tileWidth = node.tileHeight = level.tile;
    node.visibilitor = new CameraBasedVisibility(camera as ConstructorParameters<typeof CameraBasedVisibility>[0]);
    node.addTileRenderer(this.#renderer);
  }

  /** The colour of the light on the planks; the night takes some of it away. */
  light(color: Color, night: number): void {
    this.#light.value.copy(color).multiplyScalar(1 - night * 0.38);
  }

  update(): void {
    this.node.update();
  }

  dispose(): void {
    this.#renderer.dispose();
    this.node.dispose();
    this.#tiles.geometry?.dispose();
    this.#tiles.material?.dispose();
  }
}
