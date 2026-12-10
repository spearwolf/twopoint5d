import {on} from '@spearwolf/eventize';
import {
  AnimatedFrames,
  AsepriteJson,
  defineSprite,
  Display,
  FeatureSprites,
  FlatPlacement,
  InstancePosition,
  OnStageUpdateFrame,
  OrthographicProjection,
  paletteSwap,
  QuadBase,
  QuadSize,
  Stage2D,
  StageRenderer,
  TextureColor,
  TextureFactory,
} from '@spearwolf/twopoint5d';
import {Color, DataTexture, SRGBColorSpace} from 'three/webgpu';

// serve your files at these paths, next to the page
const JSON_URL = '/assets/fighter.json';
const IMAGE_URL = '/assets/fighter.png';

// the colours of the art, in the order they first appear
const PALETTE = [
  0x140c14, 0x3c3252, 0x18121e, 0xf6c08c, 0xd88c5c, 0x9a5634, 0xf4c020, 0xfff060, 0xb8800c, 0x1c1620, 0x7c5208, 0x4a4458,
  0x26222e, 0x6e3a24,
];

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

// row 0 the colours as painted, which the swap matches exactly; rows 1 to 3 the same colours with their hue
// turned by 90°, 180° and 270°
const ROWS = 4;
const data = new Uint8Array(PALETTE.length * ROWS * 4);
const color = new Color();
const hsl = {h: 0, s: 0, l: 0};
for (let row = 0; row < ROWS; row++) {
  PALETTE.forEach((hex, x) => {
    color.setHex(hex).getHSL(hsl, SRGBColorSpace);
    color.setHSL((hsl.h + row / ROWS) % 1, hsl.s, hsl.l, SRGBColorSpace);
    const rgb = row === 0 ? hex : color.getHex();
    data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], (row * PALETTE.length + x) * 4);
  });
}
const palette = textures.update(new DataTexture(data, PALETTE.length, ROWS), 'no-mipmaps');

const PaletteSprite = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AnimatedFrames, TextureColor, paletteSwap({colors: PALETTE.length})],
});

const sprites = new FeatureSprites(PaletteSprite, {capacity: 1, textures: {colorMap, animsMap, palette}, transparent: true});
stage.scene.add(sprites);

// the quad is the untrimmed frame: the sourceSize of the sheet
const sprite = sprites.createSprite()!;
sprite.setSize(64, 64);
sprite.animId = anim;
sprite.paletteRow = 1;

on(stage, OnStageUpdateFrame, ({now}) => {
  sprites.setUniform('time', now);
  sprites.update();
});

await display.start();
