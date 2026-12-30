import {availableParallelism, constants, setPriority} from 'node:os';
import {configDefaults, defineConfig} from 'vitest/config';

// The allocation specs measure heap bytes over tens of thousands of hot-path calls. Under V8
// coverage those calls run some five times slower, and on a shared CI runner a single test took
// anywhere from 3.5 to 6 seconds — the verdict hung on the runner's load, not on the bytes. They
// form a project of their own, which the coverage run leaves out and which gives each test the time
// a measurement needs; their bytes stay a gate of their own (`pnpm test:allocations`).
const allocationSpecs = 'src/**/hot-path-allocations*.spec.ts';

// The run gives way to the desktop and to everything else on the machine; its workers inherit it.
setPriority(constants.priority.PRIORITY_BELOW_NORMAL);

export default defineConfig({
  test: {
    // more workers than this finish no sooner — the longest specs set the time — and only take the
    // cores and the memory from whoever works on the machine meanwhile
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    // the allocation specs call gc() before every measurement (`src/testing/measureAllocatedBytes.ts`),
    // and without this flag the function does not exist
    execArgv: ['--expose-gc'],
    // Every `vi.spyOn` is taken back when the next test begins, after the `afterEach` hooks of
    // its own test: a cleanup hook that needs an original calls `vi.restoreAllMocks()` itself.
    // A spy that outlives the test that installed it lies over every following test of the same
    // file, and a test that measures an order silently stops measuring anything.
    restoreMocks: true,
    // `vitest --run` runs both projects, `coverage` runs `specs` alone. A project that extends
    // this config appends its `include` to the one here, so the patterns live in the projects.
    projects: [
      {
        extends: true,
        test: {
          name: 'specs',
          // The suite lives in the sources: a spec is named `*.spec.ts` and sits next to
          // its module. The pattern is therefore pinned to `src/` instead of the default
          // glob — compiled output under `dist/` carries the same specs as `.js` and must
          // not be collected along with them.
          include: ['src/**/*.spec.ts'],
          exclude: [...configDefaults.exclude, allocationSpecs],
          // the specs that work through thousands of points take 1 to 2 s, and past the default of 5 s
          // under coverage on a busy CI runner
          testTimeout: 30_000,
          // pinned to `src/` like the specs, for the same reason: `dist/` must not contribute a copy
          benchmark: {include: ['src/**/*.bench.ts']},
        },
      },
      {
        extends: true,
        test: {
          name: 'allocations',
          include: [allocationSpecs],
          testTimeout: 30_000,
          // V8 compiles optimized code in the main thread, at the call that makes a function hot,
          // instead of on a background thread that finishes when it gets a core. Whether a double
          // on a hot path is boxed hangs on which calls are inlined, and that hangs on the moment a
          // function is optimized: with background jobs a different spec failed in each run of a
          // busy four-core CI runner (16 to 384 bytes per call), never on a quiet machine. In the
          // main thread the moment is the same on every machine, and so is the verdict
          execArgv: ['--expose-gc', '--no-concurrent-recompilation', '--no-concurrent-osr'],
          // no benchmarks: they belong to `specs`, and the default pattern would run each of them twice
          benchmark: {include: []},
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // `include` counts every file under `src/`, one no spec loads included, so a bench or a
      // helper of the specs at 0 % would pull the thresholds down. `Stylesheets.ts` writes into a
      // real `CSSStyleSheet`, which the specs — run under node, without a DOM — do not have;
      // `packages/twopoint5d-testing/test/stylesheets.test.js` covers it in the browser
      exclude: ['src/**/*.spec.ts', 'src/**/*.bench.ts', 'src/testing/**', 'src/display/Stylesheets.ts'],
      reporter: ['text-summary', 'lcov'],
      // The thresholds sit two points under the level measured when they were set — globally
      // and per module, the measured percentage rounded down minus two —, so a regression
      // turns the gate red while a line that moves does not — except `src/sprites/`, which is
      // held at 100 %: complete coverage is a requirement of the sprite module, so a line without
      // a test there is a regression, not noise. Every directory under `src/`
      // has an entry here or stands in `exclude`, and
      // `scripts/coverage/libraryCoverageThresholds.test.mjs` holds the list to that.
      thresholds: {
        statements: 95,
        branches: 92,
        functions: 95,
        lines: 95,
        'src/controls/**': {statements: 93, branches: 81, functions: 95, lines: 95},
        'src/display/**': {statements: 92, branches: 87, functions: 92, lines: 93},
        'src/fields/**': {statements: 97, branches: 95, functions: 98, lines: 97},
        // the shader graph is built by the renderer alone: `packages/twopoint5d-testing/test/grass-field.test.js` holds it
        'src/grass/**': {statements: 70, branches: 73, functions: 60, lines: 68},
        'src/ground-shadows/**': {statements: 96, branches: 93, functions: 98, lines: 98},
        'src/ground-tracks/**': {statements: 98, branches: 98, functions: 98, lines: 98},
        'src/scatter/**': {statements: 96, branches: 95, functions: 100, lines: 98},
        'src/map2d/**': {statements: 96, branches: 93, functions: 95, lines: 96},
        'src/meshes/**': {statements: 97, branches: 92, functions: 98, lines: 97},
        'src/particles/**': {statements: 95, branches: 89, functions: 98, lines: 96},
        'src/picking/**': {statements: 91, branches: 85, functions: 96, lines: 94},
        'src/sprites/**': {statements: 100, branches: 100, functions: 100, lines: 100},
        'src/stage/**': {statements: 95, branches: 91, functions: 96, lines: 96},
        'src/stage-art/**': {statements: 93, branches: 91, functions: 97, lines: 94},
        // the vertex stage of the mesh runs only in the browser tests
        'src/terrain/**': {statements: 93, branches: 95, functions: 93, lines: 93},
        'src/text/**': {statements: 98, branches: 98, functions: 98, lines: 98},
        'src/texture/**': {statements: 96, branches: 93, functions: 96, lines: 97},
        'src/utils/**': {statements: 97, branches: 97, functions: 96, lines: 97},
        'src/wind/**': {statements: 98, branches: 98, functions: 98, lines: 98},
        'src/vertex-objects/**': {statements: 95, branches: 93, functions: 94, lines: 96},
        // the shader graph is built by the renderer alone: `packages/twopoint5d-testing/test/water.test.js` holds it
        'src/water/**': {statements: 84, branches: 86, functions: 87, lines: 83},
      },
    },
  },
});
