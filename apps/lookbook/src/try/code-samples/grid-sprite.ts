import {on} from '@spearwolf/eventize';
import {
  AnimatedSpriteKind,
  Display,
  FeatureSprites,
  FrameBasedAnimations,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageRenderer,
  TextureCoords,
  TextureFactory,
  TileSet,
} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

// serve your files at these paths, next to the page
const IMAGE_URL = '/assets/nobinger-anim-sheet.png';

const display = new Display(document.querySelector('canvas')!);
display.pixelZoom = 2;

// one unit of the stage is one pixel of the art
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}));
// the stage clears the canvas every frame, or the frames would pile up
new StageRenderer(display).setClearColor(new Color('#0a0c11'), 1).add(stage);

const textures = new TextureFactory(display.renderer!, ['nearest', 'srgb']);
const colorMap = await textures.loadAsync(IMAGE_URL);

// the sheet cut into tiles, numbered from 1, row by row
const tileSet = new TileSet(new TextureCoords(0, 0, 322, 66), {tileWidth: 64, tileHeight: 64, margin: 1});

// every tile of the sheet, one after the other
const animations = new FrameBasedAnimations();
const anim = animations.add('frames', {frameRate: 10}, tileSet);
const animsMap = animations.bakeDataTexture();

const sprites = new FeatureSprites(AnimatedSpriteKind, {capacity: 1, textures: {colorMap, animsMap}, transparent: true});
stage.scene.add(sprites);

const sprite = sprites.createSprite()!;
sprite.setSize(64, 64);
sprite.animId = anim;

on(stage, OnStageUpdateFrame, ({now}) => {
  sprites.setUniform('time', now);
  sprites.update();
});

await display.start();
