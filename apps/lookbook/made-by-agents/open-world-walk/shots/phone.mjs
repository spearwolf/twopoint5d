import {devices} from 'playwright';
import {open, logs} from './look.mjs';
const {browser, context, page} = await open(devices['Pixel 7']);
const state = () => page.evaluate(() => window.__walk.state());
await page.screenshot({path: 'shots/phone.png'});
const cdp = await context.newCDPSession(page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: points.map(([x, y, id]) => ({x, y, id}))});
const before = await state();
await touch('touchStart', [[90, 650, 1]]);
await touch('touchMove', [[90, 610, 1]]);
await page.waitForTimeout(2500);
await touch('touchStart', [[90, 610, 1], [300, 500, 2]]);
await touch('touchMove', [[90, 610, 1], [200, 500, 2]]);
await page.waitForTimeout(500);
await page.screenshot({path: 'shots/phone-walk.png'});
await touch('touchEnd', []);
const after = await state();
console.log('walked by touch', Math.hypot(after.x - before.x, after.z - before.z).toFixed(1), after.average.toFixed(1), after.quality.toFixed(2));
await page.waitForTimeout(300);
console.log('stands after release', Math.hypot((await state()).x - after.x, (await state()).z - after.z) < 0.2);
await browser.close();

// does a long way hold no more than a short one?
const b = await open();
const read = () => b.page.evaluate(() => ({...window.__walk.renderer.info.memory}));
const rows = [];
for (let round = 0; round < 4; round++) {
  for (const [x, z] of [[900, 900], [0, 4]]) {
    await b.page.evaluate(([x, z]) => window.__walk.put(x, z), [x, z]);
    await b.page.waitForTimeout(3000);
  }
  const m = await read();
  rows.push([m.geometries, m.textures, m.uniformBuffers, m.total]);
}
console.log(rows);
await b.browser.close();
console.log([...new Set(logs)].slice(0, 15).join('\n'));
