import {
  CameraBasedVisibility,
  Map2D,
  Map2DTileRenderer,
  RepeatingTilesProvider,
  type TileSet,
  TileSprites,
  TileSpritesFactory,
  TileSpritesGeometry,
  TileSpritesMaterial,
} from '@spearwolf/twopoint5d';
import {uniform, vec4} from 'three/tsl';
import {type Camera, Color, type Texture} from 'three/webgpu';

export interface RepeatedLayerOptions {
  tileSet: TileSet<unknown>;
  colorMap: Texture;
  camera: Camera;
  /** the tiles side by side, 0 for a gap */
  pattern: number[];
  /** the size of a tile in the world, and the line its lower edge lies on */
  width: number;
  height: number;
  bottom: number;
  /** where the layer lies: this alone says how fast it goes by */
  z: number;
  renderOrder: number;
  /** whether the haze between the camera and the layer colours it */
  haze?: boolean;
}

/** A strip that goes on for ever to both sides, somewhere in the depth: sky, coast, coaster, waves. */
export class RepeatedLayer {
  readonly node = new Map2D();

  /** multiplies the colour of the strip: the light of the hour */
  readonly tint = new Color('#ffffff');

  readonly #renderer: Map2DTileRenderer;
  readonly #tiles: TileSprites;

  constructor({tileSet, colorMap, camera, pattern, width, height, bottom, z, renderOrder, haze = true}: RepeatedLayerOptions) {
    const material = new TileSpritesMaterial({colorMap});
    material.transparent = true;
    material.depthWrite = false;
    material.fog = haze;
    const painted = vec4(material.colorNode as ReturnType<typeof vec4>);
    material.colorNode = vec4(painted.rgb.mul(uniform(this.tint)), painted.a);
    this.#tiles = new TileSprites(new TileSpritesGeometry(24), material);
    this.#tiles.renderOrder = renderOrder;
    this.#renderer = new Map2DTileRenderer(
      new TileSpritesFactory(this.#tiles, tileSet, new RepeatingTilesProvider([pattern], 'horizontal')),
    );

    const {node} = this;
    node.rotation.x = Math.PI / 2;
    // the one row of the pattern, row 0, hangs down from the line of the node
    node.position.set(0, bottom + height, z);
    node.tileWidth = width;
    node.tileHeight = height;
    node.visibilitor = new CameraBasedVisibility(camera as ConstructorParameters<typeof CameraBasedVisibility>[0]);
    node.addTileRenderer(this.#renderer);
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
