import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('../compareBenchResults.mjs', import.meta.url));

/** @type {string} */
let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-bench-results-'));
});

afterEach(() => {
  fs.rmSync(dir, {recursive: true, force: true});
});

/**
 * A JSON report of `vitest bench` with one file and one group, as far as the script reads it.
 *
 * @param {string} root the checkout of the run, which differs from runner to runner
 * @param {Record<string, number>} medians p50 in ms by benchmark name
 */
const report = (root, medians) => ({
  testResults: [
    {
      name: `${root}/packages/twopoint5d/src/sprites/hot-path.bench.ts`,
      assertionResults: [
        {benchmarks: [{name: 'sprites', tasks: Object.entries(medians).map(([name, p50]) => ({name, latency: {p50}}))}]},
      ],
    },
  ],
});

const key = (/** @type {string} */ name) => `src/sprites/hot-path.bench.ts › sprites › ${name}`;

/**
 * @param {string} name
 * @param {unknown} content written as it is when a string
 */
const write = (name, content) => {
  const file = path.join(dir, name);
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
};

const run = (/** @type {string[]} */ ...args) =>
  spawnSync(process.execPath, [script, ...args], {encoding: 'utf8', timeout: 10_000});

/**
 * @param {Record<string, number>} before
 * @param {Record<string, number>} now
 */
const compare = (before, now) =>
  run(write('previous.json', report('/home/runner/work/a', before)), write('current.json', report('/home/other/checkout', now)));

describe('compareBenchResults.mjs', () => {
  it('lists every benchmark and exits with 0 when none is slower', () => {
    const {status, stdout, stderr} = compare({move: 0.5, 'a|b': 2}, {move: 0.479, 'a|b': 2.2});
    assert.equal(status, 0, stderr);
    assert.equal(
      stdout,
      [
        '### Benchmarks against the previous archive',
        '',
        'No benchmark takes more than 30 % longer (median); 2 compared.',
        '',
        '| Benchmark | Median before | Median now | Change |',
        '| --- | ---: | ---: | ---: |',
        `| ${key('a\\|b')} | 2.00 ms | 2.20 ms | +10.0 % |`,
        `| ${key('move')} | 0.500 ms | 0.479 ms | -4.2 % |`,
        '',
      ].join('\n'),
    );
  });

  it('marks a median more than 30 % longer and exits with 1', () => {
    const {status, stdout, stderr} = compare({move: 1, spin: 1}, {move: 1.31, spin: 1});
    assert.equal(status, 1, stderr);
    assert.match(stdout, /^1 of 2 benchmarks take more than 30 % longer \(median\)\.$/m);
    assert.ok(stdout.includes(`| ${key('move')} | 1.00 ms | 1.31 ms | **+31.0 %** |`), stdout);
    assert.ok(stdout.includes(`| ${key('spin')} | 1.00 ms | 1.00 ms | +0.0 % |`), stdout);
  });

  it('takes a median exactly 30 % longer as no finding', () => {
    // 1.3 / 1 - 1 comes out a hair above 0.3, so this pair holds the comparison to the edge
    const {status, stdout, stderr} = compare({move: 1}, {move: 1.3});
    assert.equal(status, 0, stderr);
    assert.ok(stdout.includes('| +30.0 % |'), stdout);
  });

  it('lists the benchmarks only one of the reports has one to a line, a comma in a name included', () => {
    const {status, stdout, stderr} = compare(
      {move: 1, 'six pools, one descriptor': 1},
      {move: 1, 'six pools, six descriptors': 1, 'setPosition(x, y, z)': 1},
    );
    assert.equal(status, 0, stderr);
    assert.equal(
      stdout,
      [
        '### Benchmarks against the previous archive',
        '',
        'No benchmark takes more than 30 % longer (median); 1 compared.',
        '',
        '| Benchmark | Median before | Median now | Change |',
        '| --- | ---: | ---: | ---: |',
        `| ${key('move')} | 1.00 ms | 1.00 ms | +0.0 % |`,
        '',
        'Only in this run:',
        '',
        `- ${key('six pools, six descriptors')}`,
        `- ${key('setPosition(x, y, z)')}`,
        '',
        'Only in the previous archive:',
        '',
        `- ${key('six pools, one descriptor')}`,
        '',
      ].join('\n'),
    );
  });

  /**
   * @param {ReturnType<typeof run>} result
   * @param {RegExp} message
   */
  const refused = ({status, stdout, stderr}, message) => {
    assert.equal(status, 2, stderr);
    assert.equal(stdout, '');
    assert.match(stderr, message);
    assert.equal(stderr.trimEnd().split('\n').length, 1, stderr);
  };

  it('refuses a file that is not there: exit code 2', () => {
    const current = write('current.json', report('/r', {move: 1}));
    refused(run(path.join(dir, 'nothing.json'), current), /nothing\.json/);
  });

  it('refuses broken JSON: exit code 2', () => {
    const current = write('current.json', report('/r', {move: 1}));
    refused(run(write('broken.json', '{"testResults": [\n'), current), /broken\.json/);
  });

  it('refuses a report without a benchmark: exit code 2', () => {
    const current = write('current.json', report('/r', {move: 1}));
    refused(run(write('empty.json', {testResults: []}), current), /empty\.json.*format of the JSON report/);
    refused(run(current, write('null.json', 'null')), /null\.json.*format of the JSON report/);
  });

  it('refuses a median of 0 and names the benchmark: exit code 2', () => {
    refused(compare({move: 1}, {move: 0}), /current\.json.*src\/sprites\/hot-path\.bench\.ts › sprites › move/);
  });

  it('refuses a single argument: exit code 2', () => {
    refused(run(write('current.json', report('/r', {move: 1}))), /usage:/);
  });
});
