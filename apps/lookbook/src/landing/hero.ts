// The hero of the landing page: a poster of four flat paintings — the city, the agent, the human, the
// flames — set one behind the other in real depth under a perspective camera (heroCamera.ts). At rest
// the camera sees them as they were painted (StageArt compensates the depth of every layer), so the
// flat still under the canvas shows the same picture; a pointer leans the camera to its side, and the
// scroll drives it into the scene. The splinters fly in front of the words: heroShards.ts.
//
// The art is assets-src/poster/generate.mjs; the depth of a layer stands in the name of its file.
import {Display, FramePacer, Stage2D, StageArt, StageRenderer} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';
import {DemoParts} from '~demos/utils/demoParts';
import {openHeroCamera} from './heroCamera.js';
import type {SceneEnv, SceneHandle} from './sceneHost.js';
import {openSceneShell} from './sceneShell.js';

const SUBJECT = 'hero';

const FILES = ['city@900.webp', 'robot@260.webp', 'human.webp', 'flames@-160.webp'];

export async function mount(box: HTMLElement, env: SceneEnv): Promise<SceneHandle> {
  let frames: FramePacer | undefined;
  const shell = openSceneShell({
    subject: SUBJECT,
    env,
    box,
    className: 'hero-canvas',
    still: box.querySelector('img'),
    onMotionChange: () => frames?.invalidate(),
  });
  const {canvas, signal, dispose} = shell;

  try {
    const display = shell.adopt(new Display(canvas, {pauseOutsideViewport: true, resizeToElement: box, maxPixelRatio: 2}));
    const parts = new DemoParts(display);

    const camera = openHeroCamera(box, signal);
    const {projection} = camera;
    const stage = parts.keep(new Stage2D(projection));
    // a clear ground: the flood of the page and the word behind the figures show through
    const sr = parts.keep(new StageRenderer().setClearColor(new Color(0x000000), 0).add(stage));

    const art = parts.keep(
      new StageArt({files: FILES, baseUrl: assetsUrl('poster/hero/')}, {name: SUBJECT, projection, renderer: display.renderer!}),
    );
    stage.scene.add(art);

    await Promise.all([art.loaded, display.start()]);
    if (shell.isDisposed) return {dispose};
    if (art.problems.length > 0) {
      throw new Error(`${SUBJECT}: the art did not load: ${art.problems.map(({reason}) => reason).join('; ')}`);
    }

    const human = art.layer('human');
    const robot = art.layer('robot');

    frames = parts.keep(new FramePacer(display));
    frames.onFrame(({now, deltaTime}) => {
      const moving = camera.follow(deltaTime, shell.motion);
      human.set({deg: shell.motion ? Math.sin(now * 1.1) * 1.3 : 0});
      robot.set({deg: shell.motion ? Math.sin(now * 0.8 + 2) * 0.7 : 0});
      // the way to a new target at the full rate, the sway on its own at the steady one
      return shell.motion && (moving || 'steady');
    });

    display.onRenderFrame((frame) => {
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      camera.place(stage, frame.width, frame.height);
      if (frames!.shouldDraw(frame)) {
        art.update();
        sr.renderTo(frame.renderer);
        shell.shown();
      }
    });

    frames.invalidate();
    return {dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
