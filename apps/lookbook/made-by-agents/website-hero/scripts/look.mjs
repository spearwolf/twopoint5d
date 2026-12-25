// Serves dist/ from a sub-directory, looks at it in Chromium, writes screenshots to shots/.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, normalize} from 'node:path';
import {chromium} from 'playwright';

const dist = new URL('../dist/', import.meta.url).pathname;
const shots = new URL('../shots/', import.meta.url).pathname;
const prefix = '/some/deep/dir/';
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png'};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/frame.html') {
    res.setHeader('content-type', 'text/html');
    return res.end(`<body style="margin:40px"><iframe src="${prefix}index.html" width="1000" height="600"></iframe>`);
  }
  try {
    const file = join(dist, normalize(path.slice(prefix.length) || 'index.html'));
    const body = await readFile(file);
    res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end();
  }
});
await new Promise((ok) => server.listen(5312, ok));
const base = 'http://localhost:5312';
const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']});
const log = [];

async function open(name, options, url = base + prefix + 'index.html') {
  const page = await browser.newPage(options);
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && log.push(`${name}: ${m.text()}`));
  page.on('pageerror', (e) => log.push(`${name}: ${e.message}`));
  page.on('requestfailed', (r) => log.push(`${name}: failed ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && log.push(`${name}: ${r.status()} ${r.url()}`));
  await page.goto(url);
  await page.waitForTimeout(2500);
  return page;
}
const shot = (page, name) => page.screenshot({path: `${shots}${name}.png`});

const page = await open('desktop', {viewport: {width: 1440, height: 900}});
await page.mouse.move(720, 450);
await page.waitForTimeout(1000);
await shot(page, 'guard');
await page.mouse.move(5, 450);
await page.waitForTimeout(1200);
await shot(page, 'mouse-left');
await page.mouse.move(1435, 450);
await page.waitForTimeout(1200);
await shot(page, 'mouse-right');
await page.mouse.move(1200, 500);
await page.waitForTimeout(1200);
await page.mouse.down();
await page.mouse.up();
for (const [i, ms] of [60, 110, 110, 120, 500].entries()) {
  await page.waitForTimeout(ms);
  await shot(page, `kick-${i}`);
}
await page.mouse.move(100, 500);
await page.waitForTimeout(1200);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(250);
await shot(page, 'kick-left');
await page.setViewportSize({width: 2560, height: 1300});
await page.waitForTimeout(1000);
await shot(page, 'wide-after-resize');

await page.close(); // several live canvases starve each other under software rendering

async function once(name, options, url) {
  const p = await open(name, options, url);
  await shot(p, name);
  await p.close();
}
await once('phone', {viewport: {width: 390, height: 780}, deviceScaleFactor: 3});
await once('dpr125', {viewport: {width: 1280, height: 640}, deviceScaleFactor: 1.25});

const framed = await open('iframe', {viewport: {width: 1100, height: 700}}, base + '/frame.html');
await framed.mouse.click(700, 500);
await framed.waitForTimeout(250);
await shot(framed, 'iframe');

console.log(log.join('\n') || 'no console errors or warnings, no failed requests');
await browser.close();
server.close();
