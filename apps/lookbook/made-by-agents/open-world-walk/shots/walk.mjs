import {open, logs} from './look.mjs';
const {browser, page} = await open();
const state = () => page.evaluate(() => window.__walk.state());
const hold = async (keys, ms) => {
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  for (const k of keys) await page.keyboard.up(k);
};
await page.screenshot({path: 'shots/start.png'});

// walk and curve, then look back at the trail from above
await page.evaluate(() => window.__walk.put(2, 2, Math.PI - 0.1));
await hold(['KeyW'], 2500);
await hold(['KeyW', 'KeyA'], 700);
await hold(['KeyW'], 2000);
await hold(['KeyW', 'KeyD'], 700);
await hold(['KeyW'], 1200);
console.log('walked', await state());
await page.mouse.move(640, 300);
await page.mouse.down();
await page.mouse.move(640 + 520, 420, {steps: 10});
await page.mouse.up();
await page.waitForTimeout(800);
await page.screenshot({path: 'shots/trail.png'});

// into the house from the south
await page.evaluate(() => window.__walk.put(-17, -6, Math.PI));
await page.waitForTimeout(800);
await page.screenshot({path: 'shots/house.png'});
await hold(['KeyW', 'ShiftLeft'], 3500);
const stopped = await state();
console.log('after running at the house at (-17,-20):', stopped.x, stopped.z);
await page.screenshot({path: 'shots/wall.png'});

// the crate at (3,-13)
await page.evaluate(() => window.__walk.put(3, -8, Math.PI));
await page.waitForTimeout(500);
await page.screenshot({path: 'shots/crate.png'});
await hold(['KeyW'], 2500);
console.log('gathered', (await state()).gathered);
await page.reload();
await page.waitForFunction(() => window.__walk);
await page.waitForTimeout(1000);
console.log('after reload', (await state()).gathered, 'crate stands again:', await page.evaluate(() => window.__walk.lights.has('0,-1,3')), 'other stands:', await page.evaluate(() => window.__walk.lights.has('0,-1,4')));

// far away and back: a lot of squares made and dropped
for (const [x, z] of [[900, 900], [-1500, 300], [2400, -1800]]) {
  await page.evaluate(([x, z]) => window.__walk.put(x, z), [x, z]);
  await page.waitForTimeout(3500);
  console.log('at', x, z, await page.evaluate(() => [window.__walk.lights.size, window.__walk.renderer.info.memory.geometries, window.__walk.state().average.toFixed(1), window.__walk.state().quality.toFixed(2)]));
}
await page.screenshot({path: 'shots/far.png'});
console.log([...new Set(logs)].slice(0, 15).join('\n'));
await browser.close();
