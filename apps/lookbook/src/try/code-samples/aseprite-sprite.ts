import {on} from '@spearwolf/eventize';
import {
  AnimatedSpriteKind,
  AsepriteJson,
  Display,
  FeatureSprites,
  OnStageUpdateFrame,
  OrthographicProjection,
  Stage2D,
  StageRenderer,
  TextureFactory,
} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

// serve your files at these paths, next to the page
const JSON_URL = '/assets/fighter.json';
const IMAGE_URL = '/assets/fighter.png';

const display = new Display(document.querySelector('canvas')!);
display.pixelZoom = 2;

// one unit of the stage is one pixel of the art
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}));
// the stage clears the canvas every frame, or the frames would pile up
new StageRenderer(display).setClearColor(new Color('#0a0c11'), 1).add(stage);

const textures = new TextureFactory(display.renderer!, ['nearest', 'srgb']);
const colorMap = await textures.loadAsync(IMAGE_URL);

// one animation per frame tag of the sheet
const [, , animations] = AsepriteJson.parse(await (await fetch(JSON_URL)).json());
const anim = animations.animId('idle');
const animsMap = animations.bakeDataTexture();

const sprites = new FeatureSprites(AnimatedSpriteKind, {capacity: 1, textures: {colorMap, animsMap}, transparent: true});
stage.scene.add(sprites);

// the quad is the untrimmed frame: the sourceSize of the sheet
const sprite = sprites.createSprite()!;
sprite.setSize(64, 64);
sprite.animId = anim;

on(stage, OnStageUpdateFrame, ({now}) => {
  sprites.setUniform('time', now);
  sprites.update();
});

await display.start();
