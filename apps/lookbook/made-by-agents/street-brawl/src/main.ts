import {on} from '@spearwolf/eventize';
import {
  Display, FixedFrameLoop, Map2D, Map2DTileRenderer, OnStageUpdateFrame, OrthographicProjection, ParticleEmitter,
  RectangularVisibilityArea, Stage2D, StageRenderer, TextureStore, TileSprites, TileSpritesFactory,
  TileSpritesGeometry, TileSpritesMaterial,
} from '@spearwolf/twopoint5d';
import {Color, Object3D} from 'three/webgpu';
import {createTroupe} from './actor';
import {createLayer} from './backdrop';
import {createGame, MAX_HP} from './game';
import {clearPressed, wasPressed} from './input';
import {TILE, tileData, TOP, WIDTH} from './level';

const canvas = document.getElementById('game') as HTMLCanvasElement;
// every device pixel, so that pixelSnap can keep the art even on phones
const display = new Display(canvas, {maxPixelRatio: 0});

// at least 520 × 520 units of the art, one unit never larger than a CSS pixel
const projection = new OrthographicProjection('xy|bottom-left', {
  fit: 'contain', width: 520, height: 520, maxPixelZoom: 1, pixelSnap: true,
});
const stage = new Stage2D(projection);
// built before the stage renderer: the ticks of a frame run before it is drawn
const loop = new FixedFrameLoop(display, {fps: 60});
new StageRenderer(display).setClearColor(new Color('#12063c')).add(stage);

const store = new TextureStore(display.renderer);
store.parse({
  defaultTextureClasses: ['nearest', 'srgb'],
  items: {
    fighter: {atlasUrl: 'fighter.json'},
    bot: {atlasUrl: 'bot.json'},
    palette: {imageUrl: 'bot-palette.png'},
    tiles: {imageUrl: 'tiles.png', tileSet: {tileWidth: TILE, tileHeight: TILE}},
    bursts: {atlasUrl: 'bursts.json'},
    sky: {imageUrl: 'sky.png'},
    skyline: {imageUrl: 'skyline.png'},
    streets: {imageUrl: 'streets.png'},
  },
});

const [[fighterMap, fighterAnims], [botMap, botAnims], [palette], [tileSet, tilesMap], [burstMap, burstAtlas], [sky], [skyline], [streets]] =
  await Promise.all([
    store.getAsync('fighter', ['texture', 'frameBasedAnimations']),
    store.getAsync('bot', ['texture', 'frameBasedAnimations']),
    store.getAsync('palette', ['texture']),
    store.getAsync('tiles', ['tileSet', 'texture']),
    store.getAsync('bursts', ['texture', 'atlas']),
    store.getAsync('sky', ['texture']),
    store.getAsync('skyline', ['texture']),
    store.getAsync('streets', ['texture']),
  ]);

const {scene} = stage;
const layers = [
  createLayer(scene, sky, 2048, 1024, 0, 0.04, -30),
  createLayer(scene, skyline, 1366, 640, 90, 0.18, -20),
  createLayer(scene, streets, 2772, 1024, -30, 0.5, -10),
];

// the level: a tile map turned to face the camera
const tileMaterial = new TileSpritesMaterial({colorMap: tilesMap});
tileMaterial.alphaTest = 0.5; // fence, scaffold and crates have holes
const tileSprites = new TileSprites(new TileSpritesGeometry(4096), tileMaterial);
tileSprites.frustumCulled = false;
const map = new Map2D();
map.tileWidth = map.tileHeight = TILE;
map.rotation.x = Math.PI / 2;
const area = new RectangularVisibilityArea(640, 640);
map.visibilitor = area;
map.addTileRenderer(new Map2DTileRenderer(new TileSpritesFactory(tileSprites, tileSet, tileData)));
scene.add(map);

const robots = createTroupe(scene, botMap, botAnims, 16, 1, palette);
const fighters = createTroupe(scene, fighterMap, fighterAnims, 1, 2);

// hit bursts and dust
const origin = new Object3D();
scene.add(origin);
const particles = {texture: burstMap, atlas: burstAtlas, origin, capacity: 12};
const emitters = {
  hit: new ParticleEmitter({burst: {count: 1}, life: 0.22, size: 150, grow: 1.25, frames: ['burst-0', 'burst-1', 'burst-2', 'burst-3']}, particles),
  dust: new ParticleEmitter({burst: {count: 1}, life: 0.3, size: 44, grow: 1.3, frames: ['dust-0', 'dust-1', 'dust-2']}, particles),
};
for (const emitter of Object.values(emitters)) {
  emitter.mesh.renderOrder = 3;
  emitter.mesh.frustumCulled = false;
  scene.add(emitter);
}

// a burst is born in the step after fire(), where the origin then is: one step per burst
const game = createGame(fighters, robots, (kind, x, y) => {
  origin.position.set(x, y, 3);
  origin.updateWorldMatrix(true, false);
  emitters[kind].fire();
  emitters[kind].step(0);
});

// --- HTML over the canvas
const hp = document.getElementById('hp')!;
const botCount = document.getElementById('bots')!;
const message = document.getElementById('message')!;
const title = message.querySelector('h1')!;
const text = message.querySelector('p')!;
const button = message.querySelector('button')!;
const MESSAGES = {
  ready: ['STREET BRAWL', 'Kick every bot off the street.', 'Play'],
  won: ['STREET CLEARED', 'All bots are scrap.', 'Again'],
  lost: ['KNOCKED OUT', 'The bots keep the street.', 'Retry'],
};
let shownHud = '';
function updateHud() {
  const {status} = game.state;
  const left = game.bots.filter((b) => !b.dead).length;
  const key = `${status}/${game.hero.hp}/${left}`;
  if (key === shownHud) return;
  shownHud = key;
  const health = Math.max(0, game.hero.hp);
  hp.textContent = '■'.repeat(health) + '□'.repeat(MAX_HP - health);
  hp.setAttribute('aria-valuenow', String(health));
  botCount.textContent = String(left);
  message.hidden = status === 'playing';
  if (status !== 'playing') [title.textContent, text.textContent, button.textContent] = MESSAGES[status];
}
const start = () => {
  game.reset();
  clearPressed();
  button.blur();
};
button.addEventListener('click', start);
addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && game.state.status !== 'playing') start();
});

loop.onTick(({fixedDelta}) => {
  if (game.state.status === 'ready' && (wasPressed('jump') || wasPressed('kick'))) start();
  game.tick(fixedDelta);
});

on(stage, OnStageUpdateFrame, ({now, deltaTime}) => {
  const {hero, bots, state} = game;
  const {width, height} = stage;
  const {alpha} = loop;

  // the street stays a fixed share above the lower edge, on a phone above the touch buttons
  const touch = document.body.classList.contains('touch');
  const floor = Math.round(Math.max(touch ? (height > width ? 0.24 : 0.28) : 0.12, 90 / height) * height);
  const baseY = Math.round(height / 2 - floor);
  const heroX = hero.prevX + (hero.x - hero.prevX) * alpha;
  const heroY = hero.prevY + (hero.y - hero.prevY) * alpha;
  const half = width / 2;
  const camX = Math.round(width >= WIDTH ? WIDTH / 2 : Math.min(WIDTH - half, Math.max(half, heroX + hero.facing * width * 0.08)));
  const camY = baseY + Math.round(Math.max(0, heroY + 300 - (height - floor)));
  const shake = state.shake > 0 ? Math.round(Math.sin(now * 90) * 5) : 0;
  stage.camera!.position.x = camX + shake;
  stage.camera!.position.y = camY;

  for (const layer of layers) layer(camX, camY, baseY, width + 16);

  if (area.width !== width + 2 * TILE) area.width = width + 2 * TILE;
  if (area.height !== height + 2 * TILE) area.height = height + 2 * TILE;
  map.centerX = camX;
  map.centerY = TOP - camY;
  map.position.set(camX, camY, 0);
  map.update();

  hero.draw(alpha, now);
  for (const bot of bots) bot.draw(alpha, now);
  for (const troupe of [fighters, robots]) {
    troupe.mesh.setUniform('time', now);
    troupe.mesh.update();
  }
  for (const emitter of Object.values(emitters)) emitter.step(deltaTime);
  updateHud();
});

if (import.meta.env.DEV) Object.assign(window, {brawl: {game, display, stage}});

await display.start();
