import {on} from '@spearwolf/eventize';
import {
  Anchor,
  AnimatedFrames,
  defineSprite,
  Display,
  FeatureSprites,
  FlatPlacement,
  Flip,
  InstancePosition,
  Map2D,
  Map2DTileRenderer,
  OnStageResize,
  OnStageUpdateFrame,
  OrthographicProjection,
  QuadBase,
  QuadSize,
  RectangularVisibilityArea,
  RepeatingTilesProvider,
  Stage2D,
  StageRenderer,
  TextureColor,
  TexturedSpriteKind,
  TextureStore,
  TileSprites,
  TileSpritesFactory,
  TileSpritesGeometry,
  TileSpritesMaterial,
} from '@spearwolf/twopoint5d';
import {Color, Group} from 'three/webgpu';

// The backdrop, back to front: size of the image, bottom edge above the street, share of the camera
// it scrolls by (art/README.md).
const BACKDROP = [
  {id: 'sky', width: 2048, height: 1024, bottom: 0, factor: 0.04},
  {id: 'skyline', width: 1366, height: 640, bottom: 90, factor: 0.18},
  {id: 'streets', width: 2772, height: 1024, bottom: -30, factor: 0.5},
];
const GROUND = 96; // from the bottom of the window up to the line she stands on
const CAMERA_RANGE = 240; // how far the pointer takes the camera to either side
const JUMP_HEIGHT = 130;
const LUNGE = 110;

const display = new Display(document.getElementById('city'), {maxPixelRatio: 0});

// one pixel of the art = one CSS pixel or smaller, always a whole number of device pixels
const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}));
new StageRenderer(display).setClearColor(new Color('#12063c')).add(stage);

// everything stands on the street line: y = 0 of this group
const world = new Group();
stage.scene.add(world);

const pointer = {x: 0}; // -1 … 1 across the window
const calm = matchMedia('(prefers-reduced-motion: reduce)');
addEventListener('pointermove', (event) => {
  pointer.x = (event.clientX / innerWidth) * 2 - 1;
});

display.onInit(async ({renderer}) => {
  const store = new TextureStore(renderer);
  store.parse({
    defaultTextureClasses: ['nearest', 'srgb'],
    items: {
      sky: {imageUrl: 'sky.png'},
      skyline: {imageUrl: 'skyline.png'},
      streets: {imageUrl: 'streets.png'},
      tiles: {imageUrl: 'tiles.png', tileSet: {tileWidth: 64, tileHeight: 64}},
      fighter: {atlasUrl: 'fighter.json'},
    },
  });

  const [backdrop, [tileSet, tileTexture], [fighterTexture, animations]] = await Promise.all([
    Promise.all(BACKDROP.map(({id}) => store.getAsync(id, 'texture'))),
    store.getAsync('tiles', ['tileSet', 'texture']),
    store.getAsync('fighter', ['texture', 'frameBasedAnimations']),
  ]);

  // --- backdrop: per layer as many copies side by side as the window needs
  const layers = BACKDROP.map((def, i) => {
    const mesh = new FeatureSprites(TexturedSpriteKind, {
      capacity: 4,
      grow: true,
      textures: {colorMap: backdrop[i]},
      transparent: true,
    });
    mesh.position.z = -30 + i * 10;
    world.add(mesh);
    return {...def, mesh, copies: []};
  });

  // --- street and the wall below it: a tile map that repeats sideways
  const map = new Map2D();
  map.tileWidth = 64;
  map.tileHeight = 64;
  map.rotation.x = Math.PI / 2; // faces the camera, its rows run down the screen
  const area = new RectangularVisibilityArea(1, 384);
  map.visibilitor = area;
  const tiles = new TileSprites(new TileSpritesGeometry(1000), new TileSpritesMaterial({colorMap: tileTexture}));
  const pattern = new RepeatingTilesProvider(
    [
      [2, 2, 3, 2, 2, 2, 2, 3, 2],
      [6, 6, 6, 7, 6, 6, 6, 6, 6],
      [6, 6, 6, 6, 6, 6, 7, 6, 6],
    ],
    'horizontal', // nothing above the street
  );
  map.addTileRenderer(new Map2DTileRenderer(new TileSpritesFactory(tiles, tileSet, pattern)));
  world.add(map);

  // --- her
  const Fighter = defineSprite({
    base: QuadBase,
    features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip],
  });
  const fighters = new FeatureSprites(Fighter, {
    capacity: 1,
    textures: {colorMap: fighterTexture, animsMap: animations.bakeDataTexture()},
    transparent: true,
  });
  fighters.position.z = 10;
  world.add(fighters);

  const fighter = fighters.createSprite();
  fighter.setSize(384, 304); // the untrimmed canvas of the sheet
  fighter.setAnchorFromPivot(animations.animation('idle').frames[0]); // feet on the position

  let now = 0;
  const play = (name) => {
    fighter.animId = animations.animId(name);
    fighter.animOffset = -now; // from its first frame
    fighters.spritePool?.touchVO(fighter, 'anim');
  };
  play('idle');

  const airTime = animations.animation('flying-kick').cycleDuration;
  const landTime = animations.animation('land').cycleDuration;
  let kick; // {t, fromY, fromX, dir} while she is in the air or landing
  let x = 0; // offset from her spot
  let y = 0;
  let cameraX = 0;
  let spot = 0; // where she stands, on the ground plane, with the camera at rest

  const layout = () => {
    // she stands right of the headline; in the middle of a narrow window
    spot = stage.width > 900 ? Math.round(stage.width * 0.12) : 0;
    world.position.y = GROUND - Math.floor(stage.height / 2);
    area.width = stage.width + 128;
    for (const layer of layers) {
      const needed = Math.ceil(stage.width / layer.width) + 2;
      while (layer.copies.length < needed) {
        const sprite = layer.mesh.createSprite();
        sprite.setSize(layer.width, layer.height);
        sprite.setTexCoords(0, 0, 1, 1);
        layer.copies.push(sprite);
      }
    }
  };
  on(stage, OnStageResize, layout);
  layout();

  addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    // she turns towards the click
    const herScreenX = stage.width / 2 + spot - cameraX + x;
    const dir = (event.clientX / innerWidth) * stage.width < herScreenX ? -1 : 1;
    fighter.flipX = dir < 0 ? 1 : 0;
    fighters.spritePool?.touchVO(fighter, 'flip');
    kick = {t: 0, fromY: y, fromX: x, dir, landed: false};
    play('flying-kick');
  });

  on(stage, OnStageUpdateFrame, (frame) => {
    const {deltaTime} = frame;
    now = frame.now;

    const range = Math.min(CAMERA_RANGE, stage.width * 0.12); // she stays in a narrow window
    const target = calm.matches ? 0 : pointer.x * range;
    cameraX += (target - cameraX) * (1 - Math.exp(-6 * deltaTime));

    for (const {copies, width, height, bottom, factor} of layers) {
      // the copy nearest the middle, then its neighbours to both sides
      const offset = Math.round(-cameraX * factor) % width;
      const middle = Math.floor(copies.length / 2);
      copies.forEach((sprite, i) => sprite.setPosition(offset + (i - middle) * width, bottom + height / 2));
    }
    map.centerX = Math.round(cameraX);

    if (kick) {
      kick.t += deltaTime;
      const p = Math.min(kick.t / airTime, 1);
      const arc = Math.sin(Math.PI * p);
      // a kick started in mid-air goes on from where she is
      y = kick.fromY * (1 - p) + JUMP_HEIGHT * arc;
      x = kick.fromX * (1 - p) + kick.dir * LUNGE * arc;
      if (p === 1 && !kick.landed) {
        kick.landed = true;
        play('land');
      }
      if (kick.t >= airTime + landTime) {
        kick = undefined;
        play('idle');
      }
    }
    fighter.setPosition(spot - Math.round(cameraX) + Math.round(x), Math.round(y));

    map.update();
    fighters.setUniform('time', now);
    fighters.update();
    for (const {mesh} of layers) mesh.update();
  });
});

await display.start();
