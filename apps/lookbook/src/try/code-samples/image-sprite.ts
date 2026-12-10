import {on} from '@spearwolf/eventize';
import {
  Display,
  FeatureSprites,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageRenderer,
  TexturedSpriteKind,
  TextureFactory,
} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

// serve your files at these paths, next to the page
const IMAGE_URL = '/assets/splotchs-256x.png';

const display = new Display(document.querySelector('canvas')!);
display.pixelZoom = 2;

// one unit of the stage is one pixel of the art
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}));
// the stage clears the canvas every frame, or the frames would pile up
new StageRenderer(display).setClearColor(new Color('#0a0c11'), 1).add(stage);

const textures = new TextureFactory(display.renderer!, ['nearest', 'srgb']);
const colorMap = await textures.loadAsync(IMAGE_URL);

const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap}, transparent: true});
stage.scene.add(sprites);

const sprite = sprites.createSprite()!;
sprite.setSize(774, 819);
sprite.setTexCoords(0, 0, 1, 1);

on(stage, OnStageUpdateFrame, () => {
  sprites.update();
});

await display.start();
