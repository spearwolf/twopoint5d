import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vitest/config';

// the aliases of tsconfig.json, which Astro resolves for the pages and Vitest does not read
const alias = (dir: string): string => fileURLToPath(new URL(`./src/${dir}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {'~components': alias('components'), '~demos': alias('demos'), '~layouts': alias('layouts')},
  },
  test: {
    // the specs of the logic helpers, next to their modules; the demo pages themselves are left to
    // the preview generator
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    // the specs that plant a wood pass the default of 5 s under coverage on a busy CI runner
    testTimeout: 30_000,
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      // the modules a spec holds, named one by one: a glob over src/demos would count the shader code
      // of every scene, which no spec reaches, and pull the thresholds down with it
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
        'src/landing/hordeTracks.ts',
        'src/landing/landingData.ts',
        'src/landing/sceneHost.ts',
        'src/landing/sceneShell.ts',
        'src/landing/scrollerText.ts',
        'src/landing/shardGeometry.ts',
        'src/landing/stackFraming.ts',
        'src/landing/stackPose.ts',
        'src/site/atlas.ts',
        'src/site/changelog.ts',
        'src/site/credits.ts',
        'src/site/markdownTwin.ts',
        'src/site/siteLinks.ts',
        'src/site/urlContract.ts',
      ],
      reporter: ['text-summary'],
      // two points under the level measured when they were set — the measured percentage rounded
      // down, minus two —, as in packages/twopoint5d/vite.config.ts: a regression turns the gate
      // red, a line that moves does not
      thresholds: {statements: 75, branches: 66, functions: 74, lines: 76},
    },
  },
});
