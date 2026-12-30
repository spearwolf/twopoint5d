import {availableParallelism, constants, setPriority} from 'node:os';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vitest/config';

// the aliases of tsconfig.json, which Astro resolves for the pages and Vitest does not read
const alias = (dir: string): string => fileURLToPath(new URL(`./src/${dir}`, import.meta.url));

// The run gives way to the desktop and to everything else on the machine; its workers inherit it.
setPriority(constants.priority.PRIORITY_BELOW_NORMAL);

export default defineConfig({
  resolve: {
    alias: {'~components': alias('components'), '~demos': alias('demos'), '~layouts': alias('layouts')},
  },
  test: {
    // the specs of the demos, the landing page, the site and the components, next to their modules;
    // the demo pages themselves are left to the preview generator
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    // the cache would keep the file `@spearwolf/twopoint5d` resolved to: a changed `exports` in the
    // manifest of the library leaves the text of a spec as it is, and with it the cached module
    fsModuleCache: false,
    // more workers than this finish no sooner — the longest specs set the time — and only take the
    // cores and the memory from whoever works on the machine meanwhile
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    // the specs that plant a wood pass the default of 5 s under coverage on a busy CI runner
    testTimeout: 30_000,
    // a beforeAll() that works out a land for its specs is as slow there; the default is 10 s
    hookTimeout: 30_000,
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      // the modules a spec holds, named one by one: a glob over src/demos would count the shader code
      // of every scene, which no spec reaches, and pull the thresholds down with it.
      // `scripts/coverage/lookbookCoverageModules.test.mjs` holds every module with a spec of its own
      // name to this list
      include: [
        'src/components/countFittingTags.ts',
        'src/demos/utils/atlasFrame.ts',
        'src/demos/utils/checkJson.ts',
        'src/demos/utils/demoInit.ts',
        'src/demos/utils/demoParts.ts',
        'src/demos/utils/disposeMaterial.ts',
        'src/demos/utils/fetchAsset.ts',
        'src/demos/utils/seededRandom.ts',
        'src/demos/ash-drift/Bike.ts',
        'src/demos/ash-drift/Hunter.ts',
        'src/demos/ash-drift/lakeside.ts',
        'src/demos/ash-drift/signature.ts',
        'src/demos/boardwalk-brawl/Body.ts',
        'src/demos/boardwalk-brawl/boxes.ts',
        'src/demos/boardwalk-brawl/PierLevel.ts',
        'src/demos/gale-wood/folkSchedule.ts',
        'src/demos/gale-wood/lane.ts',
        'src/demos/gale-wood/Leaves.ts',
        'src/demos/gale-wood/places.ts',
        'src/demos/gale-wood/trunks.ts',
        'src/demos/long-shadows/land.ts',
        'src/demos/long-shadows/poses.ts',
        'src/demos/long-shadows/sun.ts',
        'src/demos/dead-mile/Autopilot.ts',
        'src/demos/dead-mile/crash.ts',
        'src/demos/dead-mile/Drive.ts',
        'src/demos/dead-mile/highways.ts',
        'src/demos/dead-mile/Lamps.ts',
        'src/demos/dead-mile/places.ts',
        'src/demos/dead-mile/Wasteland.ts',
        'src/demos/shieldmaiden-ride/Finds.ts',
        'src/demos/shieldmaiden-ride/flight.ts',
        'src/demos/shieldmaiden-ride/gait.ts',
        'src/demos/shieldmaiden-ride/landscape.ts',
        'src/demos/shieldmaiden-ride/noise.ts',
        'src/demos/shieldmaiden-ride/Obstacles.ts',
        'src/demos/shieldmaiden-ride/places.ts',
        'src/demos/shieldmaiden-ride/SpringBones.ts',
        'src/demos/drowned-district/ages.ts',
        'src/demos/drowned-district/Autopilot.ts',
        'src/demos/drowned-district/drive.ts',
        'src/demos/drowned-district/plan.ts',
        'src/demos/rooftop-duel/Autopilot.ts',
        'src/demos/rooftop-duel/Cloth.ts',
        'src/demos/rooftop-duel/moves.ts',
        'src/demos/rooftop-duel/plan.ts',
        'src/demos/rooftop-duel/rounds.ts',
        'src/demos/rooftop-duel/Storm.ts',
        'src/demos/tall-grass/Comber.ts',
        'src/demos/tall-grass/Controls.ts',
        'src/demos/tall-grass/Film.ts',
        'src/demos/tall-grass/Lane.ts',
        'src/demos/tall-grass/Lawn.ts',
        'src/demos/tall-grass/Pilot.ts',
        'src/demos/tall-grass/plan.ts',
        'src/demos/tall-grass/Suburb.ts',
        'src/demos/tall-grass/Walker.ts',
        'src/demos/terrace-glider/Autopilot.ts',
        'src/demos/terrace-glider/Flight.ts',
        'src/demos/terrace-glider/gorge.ts',
        'src/demos/terrace-glider/lands.ts',
        'src/demos/terrace-glider/noise.ts',
        'src/demos/terrace-glider/ridges.ts',
        'src/demos/terrace-glider/Walk.ts',
        'src/demos/hacker-wood/serpent.ts',
        'src/demos/hacker-wood/cameraPath.ts',
        'src/demos/hacker-wood/hackerPose.ts',
        'src/demos/hacker-wood/freeSpot.ts',
        'src/demos/hacker-wood/glitchAway.ts',
        'src/demos/palm-grove/diagnostics.ts',
        'src/demos/palm-grove/nearPalms.ts',
        'src/demos/palm-grove/scatter.ts',
        'src/demos/stage-art-layer-files/heldBackFetch.ts',
        'src/demos/stage-masks/CrawlRig.ts',
        'src/demos/stage-masks/helpers.ts',
        'src/demos/stage-masks/SeanceClock.ts',
        'src/demos/stage-masks/TransitionCycler.ts',
        'src/landing/creatureMood.ts',
        'src/landing/hordeTracks.ts',
        'src/landing/landingData.ts',
        'src/landing/sceneHost.ts',
        'src/landing/sceneShell.ts',
        'src/landing/scrollerText.ts',
        'src/landing/shardGeometry.ts',
        'src/landing/stackFraming.ts',
        'src/landing/stackPose.ts',
        'src/site/agentCommands.ts',
        'src/site/atlas.ts',
        'src/site/changelog.ts',
        'src/site/credits.ts',
        'src/site/llmsTxt.ts',
        'src/site/markdownTwin.ts',
        'src/site/siteLinks.ts',
        'src/site/urlContract.ts',
      ],
      reporter: ['text-summary'],
      // two points under the level measured when they were set — the measured percentage rounded
      // down, minus two —, as in packages/twopoint5d/vite.config.ts: a regression turns the gate
      // red, a line that moves does not
      thresholds: {statements: 92, branches: 86, functions: 91, lines: 93},
    },
  },
});
