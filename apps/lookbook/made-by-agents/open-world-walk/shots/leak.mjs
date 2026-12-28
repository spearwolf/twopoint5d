import {open, logs} from './look.mjs';
const {browser, page} = await open();
const rows = [];
for (let round = 0; round < 14; round++) {
  for (const [x, z] of [[900, 900], [0, 4]]) {
    await page.evaluate(([x, z]) => window.__walk.put(x, z), [x, z]);
    await page.waitForFunction(() => window.__walk.budget.settled, null, {timeout: 30000});
    await page.waitForTimeout(1200);
  }
  rows.push(await page.evaluate(() => window.__walk.renderer.info.memory.uniformBuffers));
}
console.log(rows.join(' '));
await page.screenshot({path: 'shots/start.png'});
console.log([...new Set(logs)].slice(0, 15).join('\n'));
await browser.close();
