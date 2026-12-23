// `pnpm lookbook:generate-landing-stills`: opens the landing page in Chromium, lets each live scene
// draw, and writes what it shows as the still of its box, apps/lookbook/public/images/landing/<name>.webp.
// See the "Landing page stills" section of apps/lookbook/README.md.
//
// Exit: 0 every still written, 1 a still failed, 2 the run could not start.
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {
  alphaBounds,
  centredBox,
  mostFrequent,
  parseStillsArgs,
  STILL_QUALITY,
  STILL_SCALE,
  STILLS,
  stillsDir,
} from './landingStills.mjs';
import {firstLine, withPreviewBrowser, writeAtomically} from './previewBrowser.mjs';
import {webpSize} from './webpSize.mjs';

/** @typedef {import('playwright').Page} Page */
/** @typedef {{x: number, y: number, width: number, height: number}} Box */

// Everything but the canvas of the scene goes: the wall and the boxes clear, every other element
// unseen, so the still is the scene alone on a clear ground, and the page around it shows through
const ONLY_SCENES = `
  html, body, .wall {background: transparent !important}
  body * {visibility: hidden !important}
  astro-dev-toolbar {display: none !important}
`;

// the layer stack: its box made larger than the turned stack, so that the scene frames it whole,
// unpanned (stackFraming.ts), with its turn point in the middle of the canvas
const STACK_BOX = {width: 720, height: 400};
// the poses the stack shows by the time the blink of the critter has come and gone once or more
const STACK_SAMPLES = 9;
const COMIC_SAMPLES = 9;
// the inside of the comic panel on the desktop (landing.css, .panel, without its frame)
const COMIC_BOX = {width: 564, height: 372};
const SAMPLE_INTERVAL_MS = 300;
// the scroller: a band as wide as a large desktop; narrower ones show its left part
const SCROLLER_VIEW = {width: 1920, height: 1080};
// how long the text runs before the scroller is taken: well into its wave
const SCROLLER_RUN_MS = 1500;

/**
 * @param {Page} page
 * @param {string} scene the `data-scene` of the box whose still the scene hides once it draws
 * @param {number} timeoutMs
 */
async function untilDrawn(page, scene, timeoutMs) {
  await page.waitForSelector(`[data-scene="${scene}"] > img[hidden]`, {state: 'attached', timeout: timeoutMs});
}

/**
 * A WebP of `clip` at STILL_SCALE device pixels per CSS pixel, on a clear ground. page.screenshot()
 * knows PNG and JPEG only; the DevTools protocol of Chromium writes WebP.
 *
 * @param {Page} page
 * @param {Box} clip in CSS pixels of the page
 * @returns {Promise<Buffer>}
 */
async function captureWebp(page, clip) {
  // the protocol places the clip in the page, Playwright in the view
  const scroll = await page.evaluate(() => ({x: window.scrollX, y: window.scrollY}));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', {color: {r: 0, g: 0, b: 0, a: 0}});
    const {data} = await cdp.send('Page.captureScreenshot', {
      format: 'webp',
      quality: STILL_QUALITY,
      clip: {...clip, x: clip.x + scroll.x, y: clip.y + scroll.y, scale: STILL_SCALE},
    });
    return Buffer.from(data, 'base64');
  } finally {
    await cdp.detach();
  }
}

/**
 * The alpha of every pixel of `clip` on a clear ground, decoded by the page itself.
 *
 * @param {Page} page
 * @param {Box} clip
 * @returns {Promise<{alpha: Uint8Array, width: number, height: number}>}
 */
async function captureAlpha(page, clip) {
  const png = await page.screenshot({clip, omitBackground: true});
  const {alpha, width, height} = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], {type: 'image/png'}));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'));
    context.drawImage(bitmap, 0, 0);
    const {data} = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let text = '';
    for (let i = 3; i < data.length; i += 4) text += String.fromCharCode(data[i] ?? 0);
    return {alpha: btoa(text), width: bitmap.width, height: bitmap.height};
  }, png.toString('base64'));
  return {alpha: Buffer.from(alpha, 'base64'), width, height};
}

/**
 * Captures `clip` `samples` times, SAMPLE_INTERVAL_MS apart, and answers the capture that came out
 * most often: the pose the scene holds longest.
 *
 * @param {Page} page
 * @param {Box} clip
 * @param {number} samples
 * @returns {Promise<Buffer>}
 */
async function captureSteadiest(page, clip, samples) {
  /** @type {Buffer[]} */
  const captures = [];
  for (let i = 0; i < samples; i++) {
    if (i > 0) await delay(SAMPLE_INTERVAL_MS);
    captures.push(await captureWebp(page, clip));
  }
  return /** @type {Buffer} */ (captures[mostFrequent(captures)]);
}

/**
 * @param {Page} page
 * @param {string} selector
 * @returns {Promise<Box>}
 */
async function boxOf(page, selector) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not on the page`);
  return box;
}

/**
 * The layer stack in the middle pose of its sway, which it holds under reduced motion, the critter
 * with its eye open: centred on the point the camera turns about, as far out as the stack reaches.
 *
 * @type {(page: Page, timeoutMs: number) => Promise<Buffer>}
 */
async function layerStack(page, timeoutMs) {
  await page.addStyleTag({
    content: `${ONLY_SCENES}
      .stack-box {position: fixed !important; inset: auto !important; top: 0 !important; left: 0 !important;
        width: ${STACK_BOX.width}px !important; height: ${STACK_BOX.height}px !important; scale: none !important}
      .stack {clip-path: none !important}
      .stack-canvas {visibility: visible !important}`,
  });
  await untilDrawn(page, 'layer-stack', timeoutMs);
  // the scene may have started in the box of the page: the display takes the new size in a frame
  await page.waitForFunction(
    ({width, height}) => {
      const canvas = document.querySelector('.stack-canvas');
      return canvas?.clientWidth === width && canvas.clientHeight === height;
    },
    STACK_BOX,
    {timeout: timeoutMs},
  );
  await delay(SAMPLE_INTERVAL_MS);
  const canvas = await boxOf(page, '.stack-canvas');
  const {alpha, width, height} = await captureAlpha(page, canvas);
  const bounds = alphaBounds(alpha, width, height);
  if (!bounds) throw new Error('the stack drew nothing');
  if (bounds.left === 0 || bounds.top === 0 || bounds.right === width || bounds.bottom === height) {
    throw new Error('the stack reaches the edge of its canvas; make STACK_BOX larger');
  }
  // one CSS pixel of the page around the stack: the dashed frames of the planes stay whole
  const box = centredBox(bounds, width, height, width / canvas.width, 1);
  return captureSteadiest(page, {...box, x: canvas.x + box.x, y: canvas.y + box.y}, STACK_SAMPLES);
}

/**
 * The scroller's text on its band, mid-wave, from the visible left edge of the band on: the band
 * itself unturned and clear, its black being the page's.
 *
 * @type {(page: Page, timeoutMs: number) => Promise<Buffer>}
 */
async function scroller(page, timeoutMs) {
  await page.addStyleTag({
    content: `${ONLY_SCENES}
      .scroller-band {transform: none !important; clip-path: none !important; background: transparent !important}
      .scroller-canvas {visibility: visible !important}`,
  });
  // the band draws while it is in view
  await page.locator('.scroller-band').evaluate((band) => band.scrollIntoView({block: 'center'}));
  await untilDrawn(page, 'scroller', timeoutMs);
  await delay(SCROLLER_RUN_MS);
  const band = await boxOf(page, '.scroller-band');
  return captureWebp(page, {x: 0, y: band.y, width: SCROLLER_VIEW.width, height: band.height});
}

/**
 * The horde of the comic panel and the critter in front of it, standing under reduced motion with their
 * eyes open: the whole canvas, which reaches beyond the panel on every side. The panel is turned and the
 * canvas turned back, so the still is taken upright, and landing.css turns it as it turns the canvas.
 *
 * @type {(page: Page, timeoutMs: number) => Promise<Buffer>}
 */
async function comic(page, timeoutMs) {
  await page.addStyleTag({
    content: `${ONLY_SCENES}
      .panel {transform: none !important}
      .comic-box {position: fixed !important; top: 40px !important; left: 40px !important; overflow: visible !important;
        width: ${COMIC_BOX.width}px !important; height: ${COMIC_BOX.height}px !important; background: none !important}
      .comic-canvas {visibility: visible !important; rotate: none !important}`,
  });
  await untilDrawn(page, 'comic', timeoutMs);
  // the scene may have started in the box of the page: the display takes the new size in a frame
  await page.waitForFunction(
    ({width, height}) => {
      const canvas = document.querySelector('.comic-canvas');
      // as far beyond the box on either side (comicPanel.ts)
      return canvas && canvas.clientWidth > width && canvas.clientWidth - width === canvas.clientHeight - height;
    },
    COMIC_BOX,
    {timeout: timeoutMs},
  );
  await delay(SAMPLE_INTERVAL_MS);
  const canvas = await boxOf(page, '.comic-canvas');
  const {alpha, width, height} = await captureAlpha(page, canvas);
  if (!alphaBounds(alpha, width, height)) throw new Error('the comic panel drew nothing');
  return captureSteadiest(page, canvas, COMIC_SAMPLES);
}

/**
 * How each still is taken: the view of the page, whether it moves, and the capture.
 *
 * @type {Record<(typeof STILLS)[number], {view: {width: number, height: number}, reducedMotion: 'reduce' | 'no-preference', take: (page: Page, timeoutMs: number) => Promise<Buffer>}>}
 */
const TAKES = {
  // the desktop layout: the stack's box is set apart from it anyway
  'layer-stack': {view: {width: 1440, height: 900}, reducedMotion: 'reduce', take: layerStack},
  scroller: {view: SCROLLER_VIEW, reducedMotion: 'no-preference', take: scroller},
  comic: {view: {width: 1440, height: 900}, reducedMotion: 'reduce', take: comic},
};

/**
 * @param {import('playwright').Browser} browser
 * @param {string} rootUrl
 * @param {(typeof STILLS)[number]} name
 * @param {number} timeoutMs
 * @returns {Promise<{name: string, ok: boolean, width?: number, height?: number, kilobytes?: number, problems: string[]}>}
 */
async function takeStill(browser, rootUrl, name, timeoutMs) {
  const {view, reducedMotion, take} = TAKES[name];
  /** @type {string[]} */
  const problems = [];
  const target = path.join(stillsDir, `${name}.webp`);
  const context = await browser.newContext({viewport: view, deviceScaleFactor: STILL_SCALE, reducedMotion});
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
    });
    await page.goto(`${rootUrl}/`, {waitUntil: 'load', timeout: timeoutMs});
    const bytes = await take(page, timeoutMs);
    const {width, height} = webpSize(bytes);
    if (width % STILL_SCALE !== 0 || height % STILL_SCALE !== 0) {
      throw new Error(`the still is ${width}×${height}, no whole number of CSS pixels at ${STILL_SCALE} per CSS pixel`);
    }
    writeAtomically(target, bytes);
    return {name, ok: true, width, height, kilobytes: bytes.length / 1024, problems};
  } catch (error) {
    return {name, ok: false, problems: [...problems, firstLine(error)]};
  } finally {
    await context.close();
  }
}

async function main() {
  const options = parseStillsArgs(process.argv.slice(2));
  const names = STILLS.filter((name) => !options.only || options.only.includes(name));

  // the plain launch: the landing page draws with WebGL 2 where Chromium has no WebGPU adapter, and
  // its pixel art looks the same under either
  return withPreviewBrowser({url: options.url, headed: options.headed, root: true}, async (browser, rootUrl) => {
    console.log(`landing page at ${rootUrl}/`);
    console.log(`${names.length} still(s) into ${path.relative(process.cwd(), stillsDir)}\n`);

    let failed = 0;
    for (const name of names) {
      const {ok, width, height, kilobytes, problems} = await takeStill(browser, rootUrl, name, options.timeoutMs);
      if (!ok) failed++;
      const size = width === undefined || height === undefined ? '' : `${width}×${height} px`;
      const weight = kilobytes === undefined ? '' : `${kilobytes.toFixed(1)} KB`;
      console.log([name.padEnd(12), (ok ? 'ok' : 'FAILED').padEnd(7), size.padEnd(14), weight].join(' ').trimEnd());
      for (const problem of problems) console.log(`    ${problem}`);
    }
    console.log(`\n${names.length - failed} of ${names.length} written`);
    return failed > 0 ? 1 : 0;
  });
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(`generateLandingStills: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  },
);
