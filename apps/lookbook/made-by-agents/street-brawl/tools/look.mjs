// node tools/look.mjs <url> <out dir> — starts the game, plays a few moves and takes screenshots
import {chromium, devices} from 'playwright';

const [url = 'http://localhost:5311/', out = 'shots'] = process.argv.slice(2);
// BACKEND=webgpu tries WebGPU; the default hides navigator.gpu, so three falls back to WebGL 2
const webgpu = process.env.BACKEND === 'webgpu';
const browser = await chromium.launch(
  webgpu
    ? {channel: 'chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist']}
    : {args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']},
);
const log = [];

async function open(options) {
  const page = await browser.newPage(options);
  if (!webgpu) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', {get: () => undefined}));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && log.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => log.push(`failed: ${r.url()}`));
  await page.goto(url);
  await page.waitForTimeout(2500);
  return page;
}
const shot = (page, name) => page.screenshot({path: `${out}/${name}.png`});
const hold = async (page, key, ms) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};

const desk = await open({viewport: {width: 1280, height: 720}});
await shot(desk, '1-title');
await desk.getByRole('button', {name: 'Play'}).click();
await hold(desk, 'ArrowRight', 700);
await shot(desk, '2-run');
await desk.keyboard.press('Space');
await desk.waitForTimeout(250);
await desk.keyboard.press('KeyK');
await desk.waitForTimeout(250);
await shot(desk, '3-flying-kick');
await desk.waitForTimeout(800);
await desk.keyboard.press('KeyK');
await desk.waitForTimeout(150);
await shot(desk, '4-kick');
await hold(desk, 'ArrowRight', 1200);
await desk.waitForTimeout(900);
await shot(desk, '5-bots');

const phone = await open(devices['iPhone 13']);
await shot(phone, '6-phone-title');
await phone.getByRole('button', {name: 'Play'}).tap();
await phone.waitForTimeout(600);
await shot(phone, '7-phone');
const land = await open(devices['iPhone 13 landscape']);
await land.getByRole('button', {name: 'Play'}).tap();
await land.waitForTimeout(600);
await shot(land, '8-phone-landscape');

console.log(log.join('\n') || 'no console errors');
await browser.close();
