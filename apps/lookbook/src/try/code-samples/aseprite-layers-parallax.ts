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
import {Color} from 'three/webgpu';

// serve your files at these paths, next to the page
const JSON_URL = '/assets/drowned-platform.json';
const IMAGE_URL = '/assets/drowned-platform.png';

const display = new Display(document.querySelector('canvas')!);

// the canvas of the art, 960 × 540, less the sway at either side: its edges stay out of view
const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 864, height: 486}));
// the stage clears the canvas every frame, or the frames would pile up
new StageRenderer(display).setClearColor(new Color('#0a0c11'), 1).add(stage);

// painted art, drawn at whatever scale the stage takes: filtered linearly
const textures = new TextureFactory(display.renderer!, ['linear', 'srgb']);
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

await display.start();
