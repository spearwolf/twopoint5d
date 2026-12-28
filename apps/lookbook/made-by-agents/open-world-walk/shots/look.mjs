import {chromium} from 'playwright';

export const logs = [];
export async function open(options = {}) {
  const browser = await chromium.launch({
    channel: 'chromium',
    headless: false, // under xvfb-run: headless Chromium offers WebGPU on SwiftShader alone
    args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--disable-vulkan-surface', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({viewport: {width: 1280, height: 720}, ...options});
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`${m.type()}: ${m.text().slice(0, 400)}`));
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}\n${e.stack?.slice(0, 600)}`));
  await page.goto('http://localhost:5198/');
  await page.waitForFunction(() => window.__walk, null, {timeout: 60000}).catch(() => logs.push('no __walk after 60 s'));
  await page.waitForTimeout(1500);
  return {browser, context, page};
}
