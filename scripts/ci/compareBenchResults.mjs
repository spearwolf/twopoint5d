// Compares the medians of two JSON reports of `vitest bench` and writes a Markdown table to
// stdout, which bench.yml appends to the job summary. A benchmark whose median has grown by
// more than 30 % counts as slower — a warning, not a gate, because a single comparison on a
// shared runner can be noise.
//
//   node scripts/ci/compareBenchResults.mjs <previous results.json> <current results.json>
//
// Exit: 0 when no benchmark is slower; 1 when at least one is; 2 for a wrong number of
// arguments, a file that cannot be read, broken JSON, or a report without a usable benchmark,
// each with one line on stderr.

import fs from 'node:fs';

/** the share a median has to grow by, beyond which the benchmark counts as slower */
const SLOWER_BY = 0.3;

/**
 * @typedef {{name: string, latency?: {p50?: number}}} Task
 * @typedef {{name: string, benchmarks?: {name: string, tasks: Task[]}[]}} Assertion
 * @typedef {{testResults?: {name: string, assertionResults: Assertion[]}[]}} Report
 */

/**
 * @param {string} file
 * @returns {Map<string, number>} the median in ms by benchmark
 */
function readMedians(file) {
  /** @type {Report | null} */
  const report = JSON.parse(fs.readFileSync(file, 'utf8'));
  /** @type {Map<string, number>} */
  const medians = new Map();
  for (const {name: benchFile, assertionResults} of report?.testResults ?? []) {
    // the absolute path differs between machines and runners, the part from src/ on does not
    const source = benchFile.slice(benchFile.lastIndexOf('/src/') + 1);
    for (const {benchmarks = []} of assertionResults) {
      for (const group of benchmarks) {
        for (const task of group.tasks) {
          const key = `${source} › ${group.name} › ${task.name}`;
          const p50 = task.latency?.p50;
          if (p50 === undefined || !Number.isFinite(p50) || p50 <= 0) {
            throw new Error(`${key} has no finite, positive latency.p50`);
          }
          medians.set(key, p50);
        }
      }
    }
  }
  if (medians.size === 0) {
    throw new Error('no benchmark in it; the format of the JSON report of `vitest bench` may have changed');
  }
  return medians;
}

/**
 * Exit code 1 stands for a slower benchmark, so whatever goes wrong in here ends with 2.
 *
 * @param {string} message
 * @returns {never}
 */
function refuse(message) {
  // the message of a JSON syntax error quotes the input, line breaks included
  console.error(`compareBenchResults: ${message.replace(/\s+/g, ' ')}`);
  process.exit(2);
}

/** @param {string} file */
function mediansOf(file) {
  try {
    return readMedians(file);
  } catch (error) {
    return refuse(`${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const [previousFile, currentFile, ...surplus] = process.argv.slice(2);
if (previousFile === undefined || currentFile === undefined || surplus.length > 0) {
  refuse('usage: node scripts/ci/compareBenchResults.mjs <previous results.json> <current results.json>');
}
const previous = mediansOf(previousFile);
const current = mediansOf(currentFile);

const compared = [...current]
  .flatMap(([key, now]) => {
    const before = previous.get(key);
    if (before === undefined) return [];
    const change = now / before - 1;
    // the margin keeps a growth of exactly 30 % out: 1.3 / 1 - 1 is a hair above 0.3
    return [{key, before, now, change, slower: change > SLOWER_BY + 1e-9}];
  })
  .sort((a, b) => b.change - a.change);

const slower = compared.filter((row) => row.slower).length;
const limit = `${SLOWER_BY * 100} %`;

const lines = [
  '### Benchmarks against the previous archive',
  '',
  slower > 0
    ? `${slower} of ${compared.length} benchmarks take more than ${limit} longer (median).`
    : `No benchmark takes more than ${limit} longer (median); ${compared.length} compared.`,
  '',
  '| Benchmark | Median before | Median now | Change |',
  '| --- | ---: | ---: | ---: |',
  ...compared.map((row) => {
    const percent = `${row.change >= 0 ? '+' : ''}${(row.change * 100).toFixed(1)} %`;
    const cells = [
      row.key.replaceAll('|', '\\|'),
      `${row.before.toPrecision(3)} ms`,
      `${row.now.toPrecision(3)} ms`,
      row.slower ? `**${percent}**` : percent,
    ];
    return `| ${cells.join(' | ')} |`;
  }),
];

// a renamed benchmark would otherwise drop out of the comparison without a word
for (const [label, keys] of /** @type {const} */ ([
  ['Only in this run', [...current.keys()].filter((key) => !previous.has(key))],
  ['Only in the previous archive', [...previous.keys()].filter((key) => !current.has(key))],
])) {
  // a Markdown list, one name to a line: a benchmark's name may hold a comma itself
  if (keys.length > 0) lines.push('', `${label}:`, '', ...keys.map((key) => `- ${key}`));
}

console.log(lines.join('\n'));
// not process.exit(), which could cut off a table still on its way into a pipe
process.exitCode = slower > 0 ? 1 : 0;
