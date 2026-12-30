import config, {chromiumWebGPU} from './web-test-runner.config.js';

// `pnpm test:browser:quick`: every test file under one launcher, Chromium with WebGPU, for the time
// a change is being worked on. The other three belong to the gate (web-test-runner.config.js).
// alone on the machine it has room for one page more than beside the other three
if ((chromiumWebGPU.concurrency ?? 1) > 1) chromiumWebGPU.concurrency = 3;

/** @satisfies {import('@web/test-runner').TestRunnerConfig} */
const quickConfig = {
  ...config,
  browsers: [chromiumWebGPU],
  groups: config.groups.map((group) => ({...group, browsers: [chromiumWebGPU]})),
};

export default quickConfig;
