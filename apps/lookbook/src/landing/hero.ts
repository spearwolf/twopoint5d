// The hero of the landing page: a poster of five flat paintings — the city, the agent, the human, the
// flames, the splinters — set one behind the other in real depth under a perspective camera. At rest
// the camera sees them as they were painted (StageArt compensates the depth of every layer), so the
// flat still under the canvas shows the same picture; a pointer leans the camera to its side, and the
// scroll drives it into the scene, past the splinters.
//
// The art is assets-src/poster/generate.mjs; the depth of a layer stands in the name of its file.
import {Display, FramePacer, ParallaxProjection, Stage2D, StageArt, StageRenderer} from '@spearwolf/twopoint5d';
import {Color, PerspectiveCamera} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';
import {DemoParts} from '~demos/utils/demoParts';
import type {SceneEnv, SceneHandle} from './sceneHost.js';
import {openSceneShell} from './sceneShell.js';

const SUBJECT = 'hero';

const FILES = ['city@900.webp', 'robot@260.webp', 'human.webp', 'flames@-160.webp', 'shards@-420.webp'];

// the painted canvas, and the box in its middle a screen of any shape shows whole. The still is
// placed by the same numbers: landing.css, .hero-box > img
const ART_HEIGHT = 1300;
const SAFE = {width: 1120, height: 1120} as const;
// on a wide box the picture stands this share of the width right of the middle: the headline has the left
const ASIDE = {from: 1.2, share: 0.1} as const;

// from the camera to the plane of the figures, in artwork pixels
const DISTANCE = 1500;
// how far the camera leans at the edge of the window, and how far it sways on its own
const LEAN = {x: 420, y: 150} as const;
const SWAY = {x: 150, y: 46} as const;
// the share of the distance the scroll takes away by the time the hero has left the window
const DIVE = 0.42;
// the camera closes 1 − 1/e of the way to its target in this many seconds
const FOLLOW = 0.22;
// a sway of its own takes over this many seconds after the last move of the pointer
const IDLE = 4;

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

    const projection = new ParallaxProjection('xy|bottom-left', {
      fit: 'contain',
      ...SAFE,
      distanceToProjectionPlane: DISTANCE,
      near: 50,
      far: 8000,
    });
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

    // the camera on the plane: x and y off the axis, dive 0 … 1
    const pose = {x: 0, y: 0, dive: 0};
    const target = {x: 0, y: 0, dive: 0};
    let lastInput = Number.NEGATIVE_INFINITY;

    const readScroll = () => {
      const rect = box.getBoundingClientRect();
      target.dive = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height)));
    };
    readScroll();

    window.addEventListener('scroll', readScroll, {passive: true, signal});
    window.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType === 'touch') return;
        target.x = (event.clientX / window.innerWidth - 0.5) * 2 * LEAN.x;
        target.y = (0.5 - event.clientY / window.innerHeight) * 2 * LEAN.y;
        lastInput = display.now;
      },
      {passive: true, signal},
    );

    frames = parts.keep(new FramePacer(display));
    frames.onFrame(({now, deltaTime}) => {
      if (!shell.motion) {
        Object.assign(pose, {x: 0, y: 0, dive: 0});
        human.set({deg: 0});
        robot.set({deg: 0});
        return false;
      }
      if (now - lastInput > IDLE) {
        target.x = Math.sin(now * 0.45) * SWAY.x;
        target.y = Math.sin(now * 0.31 + 1) * SWAY.y;
      }
      const share = 1 - Math.exp(-deltaTime / FOLLOW);
      pose.x += (target.x - pose.x) * share;
      pose.y += (target.y - pose.y) * share;
      pose.dive += (target.dive - pose.dive) * share;
      human.set({deg: Math.sin(now * 1.1) * 1.3});
      robot.set({deg: Math.sin(now * 0.8 + 2) * 0.7});
      // the way to a new target at the full rate, the sway on its own at the steady one
      return (
        Math.abs(target.x - pose.x) + Math.abs(target.y - pose.y) > 6 || Math.abs(target.dive - pose.dive) > 0.002 || 'steady'
      );
    });

    const placeCamera = (width: number, height: number) => {
      const camera = stage.camera;
      if (!(camera instanceof PerspectiveCamera)) return;
      camera.position.set(pose.x, pose.y, DISTANCE * (1 - DIVE * pose.dive));
      camera.lookAt(0, 0, 0);
      // the art stands on the bottom edge of the box, however tall that is: the picture is shifted, the
      // perspective stays that of the painting
      const lift = Math.round(((ART_HEIGHT - stage.height) / 2) * (height / stage.height));
      const aside = width / height > ASIDE.from ? Math.round(-ASIDE.share * width) : 0;
      const view = camera.view;
      if (view?.offsetY !== lift || view.offsetX !== aside || view.fullWidth !== width || view.fullHeight !== height) {
        camera.setViewOffset(width, height, aside, lift, width, height);
      }
    };

    display.onRenderFrame((frame) => {
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      placeCamera(frame.width, frame.height);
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
