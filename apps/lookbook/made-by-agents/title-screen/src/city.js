import {
  FeatureSprites, Map2D, Map2DTileRenderer, RectangularVisibilityArea, RepeatingTilesProvider, TexturedSpriteKind,
  TileSprites, TileSpritesFactory, TileSpritesGeometry, TileSpritesMaterial,
} from '@spearwolf/twopoint5d';

// how many times a backdrop image lies side by side: enough for a canvas about 6000 px wide
const REPEAT = 6;
// back to front; bottom edges and scroll factors as the README of the kit gives them
const LAYERS = [
  {id: 'sky', width: 2048, height: 1024, bottom: 0, factor: 0.04},
  {id: 'skyline', width: 1366, height: 640, bottom: 90, factor: 0.18},
  {id: 'streets', width: 2772, height: 1024, bottom: -30, factor: 0.5},
];
const STREET = [2, 2, 2, 3, 2, 2, 2, 2, 3, 2, 2];
const WALL = [6, 6, 7, 6, 6, 6, 7, 7, 6, 6, 6];

/** The backdrop and the street of one stage. */
export function createCity(stage, art) {
  const layers = LAYERS.map((layer, i) => {
    const mesh = new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap: art[layer.id]}, transparent: true});
    const sprite = mesh.createSprite();
    sprite.setSize(layer.width * REPEAT, layer.height);
    sprite.setTexCoords(0, 0, REPEAT, 1);
    mesh.renderOrder = i - 10;
    mesh.frustumCulled = false;
    stage.scene.add(mesh);
    return {...layer, mesh, sprite};
  });

  const map = new Map2D();
  map.tileWidth = map.tileHeight = 64;
  map.rotation.x = Math.PI / 2; // rows run down the screen
  const area = new RectangularVisibilityArea(640, 384);
  map.visibilitor = area;
  const tiles = new TileSprites(new TileSpritesGeometry(400), new TileSpritesMaterial({colorMap: art.tileMap}));
  tiles.renderOrder = -5;
  map.addTileRenderer(
    new Map2DTileRenderer(new TileSpritesFactory(tiles, art.tileSet, new RepeatingTilesProvider([STREET, WALL], 'horizontal'))),
  );
  stage.scene.add(map);

  return {
    /** `scroll`: how far the camera has travelled, in pixels of the art. */
    update(scroll, floorY) {
      for (const {mesh, sprite, width, height, bottom, factor} of layers) {
        sprite.setPosition(-Math.floor((scroll * factor) % width), floorY + bottom + height / 2, 0);
        mesh.update();
      }
      area.width = stage.width + 128;
      map.position.y = floorY;
      map.centerX = Math.floor(scroll);
      map.update();
    },
  };
}
