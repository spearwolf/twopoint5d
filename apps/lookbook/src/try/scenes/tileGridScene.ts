// The tile-grid view of the Probierstube: a sheet cut into a grid, its tiles laid out as the sheet has
// them and repeated in every direction as an endless map that scrolls under a view from above. It runs
// the sequence the code panel writes for the same settings — ../code-samples/grid-tile-grid.ts shows it
// written out —, with the dropped file where the code fetches.
import {on} from '@spearwolf/eventize';
import {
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
import {CLEAR_COLOR, gridCells, gridPattern, TILE_CAPACITY, tilesNeeded} from '../tryCode.js';
import type {TryScene, TrySceneBuilder} from './types.js';

export const tileGridScene: TrySceneBuilder = async ({
  renderer,
  input,
  assets,
  settings,
  width: displayWidth,
  height: displayHeight,
}) => {
  const {grid} = settings;
  if (input.kind !== 'image' || grid === undefined) {
    throw new Error('The tile-grid view shows an image cut into tiles.');
  }
  const owned: {dispose(): void}[] = [];
  try {
    // the map lies on the XZ plane: a view from above, one unit one pixel of the art
    const stage = new Stage2D(new OrthographicProjection('xz|top-left', {pixelZoom: 1, pixelSnap: true}));
    owned.push(stage);
    // the stage clears the canvas every frame, or the frames would pile up
    const stageRenderer = new StageRenderer().setClearColor(new Color(CLEAR_COLOR), 1).add(stage);
    owned.push(stageRenderer);

    const textures = new TextureFactory(renderer, ['nearest', 'srgb']);
    const colorMap = await textures.loadAsync(assets.urlOf(input.image.name));
    owned.push(colorMap);

    const {width, height} = input.image;
    const tileSet = new TileSet(new TextureCoords(0, 0, width, height), grid);
    const {columns, rows} = gridCells(width, height, grid);

    const map2d = new Map2D();
    map2d.tileWidth = grid.tileWidth;
    map2d.tileHeight = grid.tileHeight;
    const area = new RectangularVisibilityArea();
    area.atLimit = 'cap';
    map2d.visibilitor = area;
    stage.scene.add(map2d);
    // released after its tile renderer, which is pushed below
    owned.push(map2d);

    const tileSprites = new TileSprites(new TileSpritesGeometry(TILE_CAPACITY), new TileSpritesMaterial({colorMap}));
    const tileRenderer = new Map2DTileRenderer(
      new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider(gridPattern(columns, rows))),
    );
    map2d.addTileRenderer(tileRenderer);
    // the renderer gives its tile slots back before the geometry and the material behind them fall
    owned.push(
      {
        dispose() {
          tileSprites.geometry?.dispose();
          tileSprites.material?.dispose();
        },
      },
      tileRenderer,
    );

    // the area covers the view
    const unsubscribeResize = on(stage, OnStageResize, ({width: w, height: h}: {width: number; height: number}) => {
      area.width = w;
      area.height = h;
    });

    // the map scrolls diagonally
    const {scroll} = settings;
    const unsubscribeFrame = on(stage, OnStageUpdateFrame, ({now}: {now: number}) => {
      map2d.centerX = now * scroll;
      map2d.centerY = now * scroll;
      map2d.update();
    });

    // more tiles than the area may keep, and the map is cut off in its middle: the visitor is told
    const noticeFor = (w: number, h: number): string | undefined =>
      tilesNeeded(w, h, grid.tileWidth, grid.tileHeight) > TILE_CAPACITY
        ? 'These tiles are too small to fill the stage; pick a larger tile size or a higher pixel zoom.'
        : undefined;
    let size = {width: displayWidth, height: displayHeight};
    let frameNo = 0;
    const scene: TryScene = {
      get notice() {
        return noticeFor(size.width, size.height);
      },
      resize(w, h) {
        size = {width: w, height: h};
      },
      renderFrame(r, seconds, deltaTime) {
        stageRenderer.resize(size.width, size.height, r.getPixelRatio());
        stageRenderer.updateFrame(seconds, deltaTime, ++frameNo);
        stageRenderer.renderTo(r);
      },
      dispose() {
        unsubscribeResize();
        unsubscribeFrame();
        for (const resource of owned.reverse()) resource.dispose();
        owned.length = 0;
      },
    };
    return scene;
  } catch (error) {
    for (const resource of owned.reverse()) resource.dispose();
    throw error;
  }
};
