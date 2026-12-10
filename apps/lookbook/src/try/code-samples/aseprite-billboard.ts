import {
  AnimatedSpriteKind,
  AsepriteJson,
  AxisBillboardPlacement,
  Display,
  FeatureSprites,
  TextureFactory,
} from '@spearwolf/twopoint5d';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {GridHelper, PerspectiveCamera, Scene} from 'three/webgpu';

// serve your files at these paths, next to the page
const JSON_URL = '/assets/fighter.json';
const IMAGE_URL = '/assets/fighter.png';

const display = new Display(document.querySelector('canvas')!);
display.pixelZoom = 2;

const textures = new TextureFactory(display.renderer!, ['nearest', 'srgb']);
const colorMap = await textures.loadAsync(IMAGE_URL);

// one animation per frame tag of the sheet
const [, , animations] = AsepriteJson.parse(await (await fetch(JSON_URL)).json());
const anim = animations.animId('idle');
const animsMap = animations.bakeDataTexture();

// upright on the ground, turned about +Y towards the camera, the pivot at the bottom edge
const sprites = new FeatureSprites(AnimatedSpriteKind, {
  capacity: 1,
  textures: {colorMap, animsMap},
  placement: AxisBillboardPlacement,
  baseArgs: [0.5, 0.5, 0, 0.5],
  transparent: true,
});

const scene = new Scene();
scene.add(new GridHelper(128, 8, 0x39414f, 0x222833), sprites);

// the quad is the untrimmed frame: the sourceSize of the sheet
const sprite = sprites.createSprite()!;
sprite.setSize(64, 64);
sprite.animId = anim;

// a camera to drag around the sprites
const camera = new PerspectiveCamera(50, 1, 1, 2560);
camera.position.set(0, 64, 160);
const controls = new OrbitControls(camera, display.canvas);
controls.target.set(0, 32, 0);

display.onResize(({width, height}) => {
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

display.onRenderFrame(({renderer, now}) => {
  controls.update();
  sprites.setUniform('time', now);
  sprites.update();
  renderer.render(scene, camera);
});

await display.start();
