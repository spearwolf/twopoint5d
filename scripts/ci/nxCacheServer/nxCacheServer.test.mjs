import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('../nxCacheServer.mjs', import.meta.url));

// every call here fails before the server serves; the timeout only catches a script
// that would start serving after all
const run = (/** @type {string[]} */ args) =>
  spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: {...process.env, NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN: 'secret'},
    timeout: 10_000,
  });

describe('nxCacheServer.mjs', () => {
  it('names an option it does not know, then prints the usage line: exit code 2', () => {
    const {status, stderr} = run(['--dri', 'cache', '--port', '0']);
    assert.equal(status, 2, stderr);
    assert.match(stderr, /'--dri'[^\n]*\nusage: /);
  });

  it('prints the usage line alone when --dir is missing: exit code 2', () => {
    const {status, stderr} = run(['--port', '0']);
    assert.equal(status, 2, stderr);
    assert.match(stderr, /^usage: [^\n]*\n$/);
  });

  it('prints the usage line alone for a port that is no whole number from 0 to 65535, and creates no --dir: exit code 2', () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-cache-server-'));
    const dir = path.join(parent, 'cache');
    try {
      for (const port of ['70000', '65536', '-1', '']) {
        const {status, stderr} = run(['--dir', dir, `--port=${port}`]);
        assert.equal(status, 2, `--port=${port}: ${stderr}`);
        assert.match(stderr, /^usage: [^\n]*\n$/, `--port=${port}`);
        assert.equal(fs.existsSync(dir), false, `--port=${port} created --dir`);
      }
    } finally {
      fs.rmSync(parent, {recursive: true, force: true});
    }
  });

  it('stops with a message when --dir cannot be created, a file stands there: exit code 2, no stack trace', () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-cache-server-'));
    const file = path.join(parent, 'cache');
    try {
      fs.writeFileSync(file, '');
      const {status, stderr} = run(['--dir', file, '--port', '0']);
      assert.equal(status, 2, stderr);
      assert.match(stderr, /^nx cache server: cannot create [^\n]*: EEXIST/);
      assert.doesNotMatch(stderr, /^\s+at /m);
    } finally {
      fs.rmSync(parent, {recursive: true, force: true});
    }
  });

  it('stops when it cannot listen, a port another server holds: exit code 2', async () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-cache-server-'));
    const holder = net.createServer();
    try {
      await new Promise((resolve) => holder.listen(0, '127.0.0.1', () => resolve(undefined)));
      // a server listening on a host and port answers an AddressInfo, not a pipe name
      const {port} = /** @type {import('node:net').AddressInfo} */ (holder.address());
      const {status, stderr} = run(['--dir', path.join(parent, 'cache'), '--port', String(port)]);
      assert.equal(status, 2, stderr);
      assert.match(stderr, /^nx cache server: listen EADDRINUSE/);
    } finally {
      holder.close();
      fs.rmSync(parent, {recursive: true, force: true});
    }
  });
});
