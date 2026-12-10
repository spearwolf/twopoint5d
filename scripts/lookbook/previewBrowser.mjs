// What both lookbook generators do around their captures: the preview server or the --url they
// were given, Chromium, the signals that stop a run, and the writing of a capture.
import fs from 'node:fs';
import os from 'node:os';
import {chromium} from 'playwright';
import {startPreviewServer} from './previewServer.mjs';

/**
 * Runs `run` with Chromium and the URL of the lookbook — `url`, or that of a preview server
 * started for the run —, and closes both after it, however it ends.
 *
 * @template T
 * @param {{url: string | undefined, headed: boolean, args?: string[], root?: boolean}} options
 *   `args` the launch arguments of Chromium; `root` hands `run` the root of the site in place of
 *   the lookbook's URL
 * @param {(browser: import('playwright').Browser, url: string) => Promise<T>} run
 * @returns {Promise<T>}
 */
export async function withPreviewBrowser({url, headed, args, root = false}, run) {
  /** @type {{baseUrl: string, stop: () => void} | undefined} */
  let server;
  /** @type {import('playwright').Browser | undefined} */
  let browser;
  // process.exit() runs the exit hook of previewServer.mjs, which ends the server, the one
  // still starting included; a closed terminal (SIGHUP) counts as well
  const onSignal = (/** @type {NodeJS.Signals} */ signal) => {
    process.exit(128 + os.constants.signals[signal]);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  process.once('SIGHUP', onSignal);

  try {
    let pageUrl = url;
    if (!pageUrl) {
      server = await startPreviewServer();
      // the server answers the lookbook's URL; with `root` the run wants the root of the site
      pageUrl = root ? server.baseUrl.replace(/\/lookbook$/, '') : server.baseUrl;
    }
    browser = await chromium.launch({headless: !headed, args});
    return await run(browser, pageUrl);
  } finally {
    await browser?.close();
    server?.stop();
  }
}

/**
 * Writes `bytes` to `target` through a temporary file beside it: a run that fails or is stopped
 * leaves the old file whole.
 *
 * @param {string} target
 * @param {Uint8Array} bytes
 */
export function writeAtomically(target, bytes) {
  const temporary = `${target}.tmp`;
  try {
    fs.writeFileSync(temporary, bytes);
    fs.renameSync(temporary, target);
  } catch (error) {
    fs.rmSync(temporary, {force: true});
    throw error;
  }
}

/**
 * The message of an error, its first line: Playwright appends its call log to a timeout.
 *
 * @param {unknown} error
 * @returns {string}
 */
export const firstLine = (error) => (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '';
