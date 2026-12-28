import {open, logs} from './look.mjs';
const {browser, page} = await open();
await page.screenshot({path: 'shots/start.png'});
await page.evaluate(() => window.__walk.put(25, -22, Math.PI));
await page.waitForTimeout(2500);
await page.screenshot({path: 'shots/ruin.png'});
console.log([...new Set(logs)].join('\n') || 'console clean');
await browser.close();
