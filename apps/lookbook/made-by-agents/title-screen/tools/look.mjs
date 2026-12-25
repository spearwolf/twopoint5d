// serves dist/ from a sub directory, clicks through the game in Chromium and writes screenshots to shots/
import {createReadStream, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname, join, normalize} from 'node:path';
import {chromium} from 'playwright';

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png'};
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/frame') {
    res.writeHead(200, {'content-type': 'text/html'});
    return res.end('<body style="margin:0"><iframe src="/some/dir/" width="640" height="360" style="border:0"></iframe>');
  }
  let file = join('dist', normalize(path.replace(/^\/some\/dir/, '')));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!path.startsWith('/some/dir/') || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, {'content-type': TYPES[extname(file)] ?? 'application/octet-stream'});
  createReadStream(file).pipe(res);
});
await new Promise((done) => server.listen(5313, done));
const url = 'http://localhost:5313/some/dir/';

const browser = await chromium.launch(); // headless: WebGL 2, the fallback of the renderer
const log = [];
const open = async (size, address = url, scale = 1) => {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.close(); // one game at a time
  const page = await browser.newPage({viewport: size, deviceScaleFactor: scale});
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && log.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && log.push(`${r.status()} ${r.url()}`));
  await page.goto(address);
  await page.waitForTimeout(9000);
  return page;
};
const shot = async (page, name, wait = 700) => {
  await page.waitForTimeout(wait);
  await page.screenshot({path: `shots/${name}.png`});
};

const page = await open({width: 1280, height: 720});
const at = (x, y) => [640 + x, 360 - y]; // view units around the centre, at zoom 1
await shot(page, '01-title');
await page.mouse.move(...at(0, -24)); // Options
await shot(page, '02-hover-options');
await page.mouse.click(...at(0, -24));
await shot(page, '03-options');
await page.keyboard.press('Enter'); // Transition: Iris -> Wipe
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter'); // fullscreen
await shot(page, '04-options-changed');
log.push(`fullscreen element: ${await page.evaluate(() => document.fullscreenElement?.tagName ?? 'none')}`);
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
await page.keyboard.press('Escape'); // back to the main page
await page.keyboard.press('ArrowDown'); // from Options
await page.keyboard.press('Enter'); // Quit
await shot(page, '05-quit');
await page.keyboard.press('Enter'); // Back to title
await page.keyboard.press('ArrowUp');
await page.keyboard.press('ArrowUp'); // focus was on Quit
await shot(page, '06-title-again');
await page.keyboard.press('Enter'); // Start, by key
await shot(page, '07-transition', 450);
await shot(page, '08-stage', 4000);
await page.keyboard.press('Escape');
await page.waitForTimeout(4000);
await page.mouse.click(...at(0, 30)); // Start, by mouse
await shot(page, '09-stage-by-click', 4000);
await page.mouse.click(...at(0, -340)); // Back, by mouse
await shot(page, '10-back-by-click', 4000);

for (const name of ['dissolve', 'iris']) {
  for (const key of ['ArrowDown', 'Enter', 'Enter', 'Escape', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
  await shot(page, `10-${name}`, 450);
  await page.waitForTimeout(4000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(4000);
}
await shot(await open({width: 800, height: 500}, `http://localhost:5313/frame`), '11-iframe');
await shot(await open({width: 390, height: 700}, url, 3), '12-phone');
await shot(await open({width: 1920, height: 1200}), '13-large');

console.log(log.join('\n') || 'no errors, no warnings');
await browser.close();
server.close();
