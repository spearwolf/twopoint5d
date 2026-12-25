import {on} from '@spearwolf/eventize';
import {
  Display, dissolve, iris, OnStageUpdateFrame, OrthographicProjection, PickRegistry, Stage2D, StageDirector, wipe,
} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';
import {loadArt} from './art.js';
import {createCity} from './city.js';
import {createBots, createFighter} from './figures.js';
import {createUi, lettering} from './ui.js';

const VIEW = {width: 800, height: 450};
const GROUND = 96; // from the bottom of the view up to the street

const canvas = document.querySelector('#game');
// maxPixelRatio 0: pixelSnap needs a buffer that reaches the screen one to one
const display = new Display(canvas, {maxPixelRatio: 0, fullscreen: {fallback: 'pseudo'}});

// one pixel of the art is one CSS pixel at most
const fit = {fit: 'contain', ...VIEW, maxPixelZoom: 1, pixelSnap: true};
const title = new Stage2D(new OrthographicProjection('xy|bottom-left', fit));
const fight = new Stage2D(new OrthographicProjection('xy|bottom-left', fit));

// pixelSnap never zooms below one buffer pixel; on a canvas too small for that it would crop the menu
display.onResize(({width, height, pixelRatio}) => {
  const snap = Math.min(width / VIEW.width, height / VIEW.height) * pixelRatio >= 1;
  if (snap === fit.pixelSnap) return;
  fit.pixelSnap = snap;
  title.needsUpdate = fight.needsUpdate = true;
});

const director = new StageDirector(display).setClearColor(new Color('#12063c'));
director.setStack([title]);

await display.start();
const renderer = display.renderer;
const art = await loadArt(renderer);

const picks = new PickRegistry();
const floorY = (stage) => -Math.floor(stage.height / 2) + GROUND;

// ---- title screen ----

const transitions = [
  {name: 'Iris', effect: iris({softness: 0.01})},
  {name: 'Wipe', effect: wipe({direction: 'left'})},
  {name: 'Dissolve', effect: dissolve({scale: 6})},
];
const settings = {transition: 0, rush: false};
let page = 'main';
let focus = 0;

const PAGES = {
  main: () => [
    ['Start', () => goTo(fight)],
    ['Options', () => open('options')],
    ['Quit', () => open('quit')],
  ],
  options: () => [
    [`Transition: ${transitions[settings.transition].name}`, () => (settings.transition = (settings.transition + 1) % transitions.length)],
    [`Bots: ${settings.rush ? 'Rush' : 'Cruise'}`, () => (settings.rush = !settings.rush)],
    // request() needs the click or key itself: every choice runs synchronously in its event
    [`Fullscreen: ${display.fullscreen.isActive ? 'On' : 'Off'}`, () => void display.fullscreen.toggle()],
    ['Back', () => open('main', 1)],
  ],
  quit: () => [['Back to title', () => open('main', 2)]],
};
const CAPTIONS = {main: '', options: 'OPTIONS', quit: 'Thanks for playing. You can close this tab.'};

const city = createCity(title, art);
const bots = createBots(title, art);
const ui = createUi(title, picks);
ui.picture('logo', 640, 110, 0, 150, (ctx, w, h) => {
  lettering('NEON FIST', 84, '#ff2bd0', '#19e3ff')(ctx, w, h);
  lettering('NEON FIST', 84, '#ffd400', 'transparent')(ctx, w - 6, h - 6);
});
const caption = ui.picture('caption', 560, 34, 0, 76, () => {});
const buttons = [0, 1, 2, 3].map((i) =>
  ui.button(`menu-${i}`, {x: 0, y: 30 - i * 54, order: i, enabled: () => i < PAGES[page]().length}),
);
ui.picture('hint', 600, 24, 0, 0, lettering('Arrows / W S choose  ·  Enter confirms  ·  Esc goes back', 13, '#ffffff'), true);

function open(next, at = 0) {
  page = next;
  focus = at;
}

let scroll = 0;
on(title, OnStageUpdateFrame, ({now, deltaTime}) => {
  const items = PAGES[page]();
  buttons.forEach((draw, i) => draw(items[i]?.[0] ?? '', i === focus));
  caption(page, lettering(CAPTIONS[page], 18, '#19e3ff'));

  const pace = settings.rush ? 2.6 : 1;
  scroll += deltaTime * 60;
  city.update(scroll, floorY(title));
  bots.update(now, deltaTime, floorY(title), pace);
  ui.update(renderer, floorY(title));
});

// ---- the stage she waits in ----

const arena = createCity(fight, art);
const fighter = createFighter(fight, art);
const hud = createUi(fight, picks);
hud.picture('round', 420, 70, 0, 172, lettering('ROUND 1', 52, '#ffd400', '#ff0a3c'));
const back = hud.button('back', {x: 0, width: 220, height: 36, onFloor: true});

on(fight, OnStageUpdateFrame, ({now}) => {
  back('Back  (Esc)', true);
  arena.update(1700, floorY(fight)); // another corner of the city, standing still
  fighter.update(now, floorY(fight));
  hud.update(renderer, floorY(fight));
});

// ---- navigation ----

function goTo(stage) {
  if (director.transitions.length) return;
  const from = stage === fight ? title : fight;
  director.replace(from, stage, {effect: transitions[settings.transition].effect, duration: 0.9});
}

/** The index of the menu button or 'back' under the pointer; nothing while a transition runs. */
function buttonAt(event) {
  const hit = picks.pick(director, {x: event.offsetX, y: event.offsetY}, canvas.getBoundingClientRect());
  return hit?.target.id;
}

canvas.addEventListener('pointermove', (event) => {
  const id = buttonAt(event);
  canvas.style.cursor = id ? 'pointer' : '';
  if (id?.startsWith('menu-')) focus = Number(id.slice(5));
});

canvas.addEventListener('click', (event) => {
  canvas.focus();
  const id = buttonAt(event);
  if (id === 'back') goTo(title);
  else if (id) PAGES[page]()[Number(id.slice(5))][1]();
});

window.addEventListener('keydown', (event) => {
  const {code} = event;
  if (director.transitions.length || event.repeat) return;
  const confirm = code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
  const escape = code === 'Escape' || code === 'Backspace';
  if (director.has(fight)) {
    if (confirm || escape) goTo(title);
  } else {
    const items = PAGES[page]();
    const step = code === 'ArrowDown' || code === 'KeyS' ? 1 : code === 'ArrowUp' || code === 'KeyW' ? -1 : 0;
    if (step) focus = (focus + step + items.length) % items.length;
    else if (confirm) items[focus][1]();
    else if (escape && page !== 'main') items.at(-1)[1]();
    else return;
  }
  event.preventDefault();
});

canvas.focus();

// the shaders of every transition and of the stage, built now instead of on the press of Start
await director.precompile(renderer, transitions.map(({effect}) => [effect]), {layers: [fight]});
