// node tools/play.mjs <url> <out dir> — drives the rules through real key presses and reports what happened
import {chromium, devices} from 'playwright';

const [url = 'http://localhost:5311/', out = 'shots'] = process.argv.slice(2);
const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
const errors = [];
const open = async (options) => {
  const page = await browser.newPage(options);
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', {get: () => undefined}));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => window.brawl?.display.frameNo > 10);
  return page;
};
const page = await open({viewport: {width: 1280, height: 720}});
const read = () =>
  page.evaluate(() => {
    const {hero, bots, state} = window.brawl.game;
    return {x: Math.round(hero.x), y: Math.round(hero.y), hp: hero.hp, anim: hero.anim, status: state.status,
      bots: bots.map((b) => ({x: Math.round(b.x), hp: b.hp, dead: b.dead > 0, anim: b.anim}))};
  });
const wait = (ms) => page.waitForTimeout(ms);
const hold = async (key, ms) => (await page.keyboard.down(key), await wait(ms), await page.keyboard.up(key));
const restart = async () => {
  await page.evaluate(() => window.brawl.game.reset());
  await wait(200);
};
const teleport = (x) => page.evaluate((x) => window.brawl.game.hero.place(x, 0), x);

const fps = await page.evaluate(() => new Promise((done) => {
  const start = window.brawl.display.frameNo;
  setTimeout(() => done((window.brawl.display.frameNo - start) / 2), 2000);
}));
console.log('fps', fps);

await page.keyboard.press('Enter');
await wait(200);
await hold('ArrowRight', 1000);
console.log('run', (await read()).x);

// crate at column 9 blocks on foot and can be jumped onto
await hold('ArrowRight', 1500);
console.log('at crate', (await read()).x, 'expected ~', 9 * 64 - 34);
await page.keyboard.down('ArrowRight');
await page.keyboard.press('Space');
await wait(250);
console.log('jumping', await read().then((s) => [s.y, s.anim]));
await page.keyboard.up('ArrowRight');

// flying kick
await restart();
await page.keyboard.press('Space');
await wait(200);
await page.keyboard.press('KeyK');
await wait(300);
console.log('air kick', await read().then((s) => [s.anim, s.y]));
await page.screenshot({path: `${out}/a-flying-kick.png`});

// one-way beam at columns 12..15, 192 high
await restart();
await teleport(13 * 64);
await page.keyboard.press('Space');
await wait(1200);
console.log('on beam y', (await read()).y, 'expected 192');

// punch and kick a bot until it dies
await restart();
await page.evaluate(() => {
  const {hero, bots} = window.brawl.game;
  hero.place(bots[0].x - 150, 0);
});
await page.keyboard.press('KeyK');
await wait(150);
await page.screenshot({path: `${out}/b-kick-hit.png`});
console.log('bot after one kick', (await read()).bots[0]);
for (let i = 0; i < 8 && !(await read()).bots[0].dead; i++) {
  await page.evaluate(() => {
    const {hero, bots} = window.brawl.game;
    hero.place(bots[0].x - 130, 0);
    hero.facing = 1;
  });
  await wait(500);
  await page.keyboard.press(i % 2 ? 'KeyJ' : 'KeyK');
  await wait(400);
}
await page.screenshot({path: `${out}/c-bot-down.png`});
console.log('bot 0', (await read()).bots[0]);

// the bots fight back, down to the knock-out
await restart();
await page.evaluate(() => {
  const {hero, bots} = window.brawl.game;
  hero.place(bots[1].x - 140, 0);
});
await wait(2500);
console.log('standing still beside a bot', await read().then((s) => [s.hp, s.status]));
await page.screenshot({path: `${out}/d-hurt.png`});
await page.waitForFunction(() => window.brawl.game.state.status === 'lost', null, {timeout: 30000}).catch(() => {});
await wait(500);
console.log('after waiting', await read().then((s) => [s.hp, s.status]));
await page.screenshot({path: `${out}/e-lost.png`});
await page.getByRole('button', {name: 'Retry'}).click();
console.log('retry', await read().then((s) => [s.hp, s.status, s.x]));

// down a gap (columns 30, 31)
await teleport(30 * 64 + 64);
await wait(150);
await page.screenshot({path: `${out}/f-gap.png`});
await wait(1500);
console.log('after the gap', await read().then((s) => [s.x, s.y, s.hp]));

// the far end and the win
await teleport(95 * 64);
await wait(400);
await page.screenshot({path: `${out}/g-far-end.png`});
await page.evaluate(() => {
  const {hero, bots} = window.brawl.game;
  for (const bot of bots.slice(0, -1)) (bot.dead = 2), (bot.fade = 0);
  bots.at(-1).hp = 1;
  hero.place(bots.at(-1).x - 140, 0);
  hero.facing = 1;
});
await page.keyboard.press('KeyK');
await wait(1500);
console.log('win', await read().then((s) => [s.status, s.anim]));
await page.screenshot({path: `${out}/h-won.png`});

// touch: real touch points on the buttons of a phone in landscape
const phone = await open(devices['iPhone 13 landscape']);
const cdp = await phone.context().newCDPSession(phone);
const centre = async (name) => {
  const box = await phone.getByRole('button', {name}).boundingBox();
  return {x: box.x + box.width / 2, y: box.y + box.height / 2};
};
const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints});
const hero = () => phone.evaluate(() => (({x, y, anim}) => [Math.round(x), Math.round(y), anim])(window.brawl.game.hero));
await phone.getByRole('button', {name: 'Play'}).tap();
const right = {...(await centre('Run right')), id: 1};
await touch('touchStart', [right]);
await phone.waitForTimeout(600);
console.log('touch run', await hero());
await touch('touchStart', [right, {...(await centre('JUMP')), id: 2}]);
await phone.waitForTimeout(200);
console.log('touch run + jump', await hero());
await phone.screenshot({path: `${out}/i-touch.png`});
const beforeSlide = (await hero())[0];
await touch('touchMove', [{...(await centre('Run left')), id: 1}]);
await phone.waitForTimeout(700);
console.log('slid to left from', beforeSlide, await hero(), await phone.evaluate(() => window.brawl.game.hero.facing));
await touch('touchEnd', []);
await phone.waitForTimeout(600);
await touch('touchStart', [{...(await centre('KICK')), id: 3}]);
await touch('touchEnd', []);
await phone.waitForTimeout(100);
console.log('touch kick', await hero());

console.log(errors.length ? errors : 'no page errors');
await browser.close();
