import {on} from '@spearwolf/eventize';
import {
  Display,
  Map2D,
  Map2DTileRenderer,
  OnStageResize,
  OnStageUpdateFrame,
  OrthographicProjection,
  RectangularVisibilityArea,
  RepeatingTilesProvider,
  Stage2D,
  StageRenderer,
  TextureCoords,
  TextureFactory,
  TileSet,
  TileSprites,
  TileSpritesFactory,
  TileSpritesGeometry,
  TileSpritesMaterial,
} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

// serve your files at these paths, next to the page
const IMAGE_URL = '/assets/nobinger-anim-sheet.png';

const display = new Display(document.querySelector('canvas')!);
display.pixelZoom = 2;

// the map lies on the XZ plane: a view from above, one unit one pixel of the art
const stage = new Stage2D(new OrthographicProjection('xz|top-left', {pixelZoom: 1, pixelSnap: true}));
// the stage clears the canvas every frame, or the frames would pile up
new StageRenderer(display).setClearColor(new Color('#0a0c11'), 1).add(stage);

const textures = new TextureFactory(display.renderer!, ['nearest', 'srgb']);
const colorMap = await textures.loadAsync(IMAGE_URL);

// the sheet cut into tiles, numbered from 1, row by row
const tileSet = new TileSet(new TextureCoords(0, 0, 322, 66), {tileWidth: 64, tileHeight: 64, margin: 1});

// the tiles as the sheet lays them out, 5 × 1, repeated in every direction
const pattern = Array.from({length: 1}, (_, row) => Array.from({length: 5}, (_, column) => 1 + row * 5 + column));

const map2d = new Map2D();
map2d.tileWidth = 64;
map2d.tileHeight = 64;
const area = new RectangularVisibilityArea();
area.atLimit = 'cap';
map2d.visibilitor = area;
stage.scene.add(map2d);

// room for every tile the area keeps: its maxVisibleTiles
const tileSprites = new TileSprites(new TileSpritesGeometry(10_000), new TileSpritesMaterial({colorMap}));
map2d.addTileRenderer(new Map2DTileRenderer(new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider(pattern))));

// the area covers the view
on(stage, OnStageResize, ({width, height}) => {
  area.width = width;
  area.height = height;
});

// the map scrolls diagonally, 32 pixels a second along either axis
on(stage, OnStageUpdateFrame, ({now}) => {
  map2d.centerX = now * 32;
  map2d.centerY = now * 32;
  map2d.update();
});

await display.start();
