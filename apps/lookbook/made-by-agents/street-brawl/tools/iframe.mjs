// node tools/iframe.mjs <url of a page holding the build in an iframe> <out dir>
import {chromium} from 'playwright';

const [url = 'http://localhost:5311/', out = 'shots'] = process.argv.slice(2);
const webgpu = process.env.BACKEND === 'webgpu';
const browser = await chromium.launch(
  webgpu
    ? {channel: 'chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist']}
    : {args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']},
);
const page = await browser.newPage({viewport: {width: 1000, height: 600}});
if (!webgpu) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', {get: () => undefined}));
const log = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && log.push(m.text()));
page.on('pageerror', (e) => log.push(e.message));
page.on('response', (r) => r.status() >= 400 && log.push(`${r.status()} ${r.url()}`));
await page.goto(url);
await page.waitForTimeout(4000);
const frame = page.frameLocator('iframe');
await frame.getByRole('button', {name: 'Play'}).click();
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1200);
await page.keyboard.up('ArrowRight');
await page.screenshot({path: `${out}/j-iframe-${webgpu ? 'webgpu' : 'webgl'}.png`});
console.log('backend', webgpu ? 'webgpu' : 'webgl2', log.slice(0, 5).join('\n') || 'no errors', log.length);
await browser.close();
