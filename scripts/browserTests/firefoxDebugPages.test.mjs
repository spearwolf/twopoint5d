// The launcher of Firefox gives each page that runs at the same time a browser of its own
// (`onePagePerBrowser()` in packages/twopoint5d-testing/web-test-runner.config.js). The launcher
// never closes the context of a page of the debug mode of a watch run, so such a page has to open
// outside that pool: this spec holds every debug page to the visible browser.

import assert from 'node:assert/strict';
import path from 'node:path';
import {it} from 'node:test';
import {pathToFileURL} from 'node:url';

const testingRoot = path.resolve(import.meta.dirname, '../../packages/twopoint5d-testing');

const {default: config} = await import(pathToFileURL(path.join(testingRoot, 'web-test-runner.config.js')).href);

it('every debug page of Firefox opens in the visible browser', async () => {
  const launcher = config.browsers.find((/** @type {{name: string}} */ browser) => browser.name === 'Firefox WebGL2');
  assert.ok(launcher, 'no launcher named "Firefox WebGL2"');
  /** @type {object[]} */
  const opened = [];
  const fake = {
    isConnected: () => true,
    once: () => {},
    newContext: async () => {
      const context = {once: () => {}};
      opened.push(context);
      return context;
    },
  };
  launcher.debugBrowser = fake;
  // no browser starts from here: a page that leaves the visible one fails on the missing executable
  launcher.launchOptions.executablePath = path.join(import.meta.dirname, 'no-such-firefox');

  const first = await launcher.createBrowserContextFn({config: {}, browser: fake});
  const second = await launcher.createBrowserContextFn({config: {}, browser: fake});

  assert.deepEqual(opened, [first, second]);
});
