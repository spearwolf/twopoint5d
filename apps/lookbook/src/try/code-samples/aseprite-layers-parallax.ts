import {on} from '@spearwolf/eventize';
import {
  AsepriteJson,
  Display,
  OnStageUpdateFrame,
  ParallaxProjection,
  Stage2D,
  StageArt,
  StageRenderer,
  TextureFactory,
} from '@spearwolf/twopoint5d';

// serve your files at these paths, next to the page
const JSON_URL = '/assets/drowned-platform.json';
const IMAGE_URL = '/assets/drowned-platform.png';

const display = new Display(document.querySelector('canvas')!);
display.pixelZoom = 2;

// the canvas of the art in view, one unit one artwork pixel
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 960, height: 540}));
new StageRenderer(display).add(stage);

const textures = new TextureFactory(display.renderer!, ['nearest', 'srgb']);
const texture = await textures.loadAsync(IMAGE_URL);
const [atlas] = AsepriteJson.parse(await (await fetch(JSON_URL)).json());

// a layer per layer of the file, at the depth its user data names, drawn as painted while the camera rests
const art = new StageArt({atlas, texture}, {projection: stage.projection, renderer: display.renderer});
stage.scene.add(art);

// the camera sways 48 artwork pixels to either side, and the layers part by their depth
on(stage, OnStageUpdateFrame, ({now}) => {
  stage.camera!.position.x = Math.sin(now * 0.5) * 48;
  art.update();
});

display.start();
