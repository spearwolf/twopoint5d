import {open, logs} from './look.mjs';
const {browser, page} = await open();
await page.screenshot({path: 'shots/start.png'});
console.log(await page.evaluate(() => window.__walk?.state()));
console.log([...new Set(logs)].slice(0, 15).join('\n'));
await browser.close();
