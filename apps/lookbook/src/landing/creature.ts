// A creature of the site, alive: the flat one of the still, in 2.5D (creatureArt.ts). It breathes, its limbs
// swing, its eye follows the pointer and wanders without one, and a click makes it jump at the viewer; one that
// is part of a link keeps that click from the link, which has the rest of its area. The camera leans after the
// pointer, a finger that wipes across the box included; at rest it sees the picture of the still.
// components/site/Creature.astro holds the box and starts the scene; beast.ts and gulper.ts say what each is.
//
// The canvas reaches beyond its box, for the hands of one that jumps: MARGIN is in Creature.astro as well.
import {Display, FramePacer, ParallaxProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {AnimationMixer, Color, LoopOnce, Vector3} from 'three/webgpu';
import {DemoParts} from '~demos/utils/demoParts';
import {type CreatureSpec, DISTANCE, loadCreature} from './creatureArt.js';
import {BOO_SECONDS, type Gaze, gazeAt, wanderingGaze} from './creatureMood.js';
import type {SceneEnv, SceneHandle, SceneModule} from './sceneHost.js';
import {openSceneShell} from './sceneShell.js';

// how far the canvas reaches beyond the box, as a share of the width and the height of the box
const MARGIN = {x: 0.3, y: 0.12} as const;

// how far the camera goes aside for a pointer at the edge of the window, and on its own
const LEAN = {x: 13, y: 5} as const;
const SWAY = {x: 4, y: 1} as const;
// the shares of the way the camera and the eye are behind by after a second are e^(-1/…)
const FOLLOW = {camera: 0.3, eye: 0.05, pupil: 0.09} as const;
// the eye follows a pointer for this many seconds after it last moved, and looks as far aside as it can
// at one this many CSS pixels away
const WATCH = 3;
const REACH = 420;
const CROSSFADE = 0.25;

/** The `mount()` of the scene of a creature. */
export const mountCreature =
  (spec: CreatureSpec): SceneModule['mount'] =>
  (box, env) =>
    mount(spec, box, env);

async function mount(spec: CreatureSpec, box: HTMLElement, env: SceneEnv): Promise<SceneHandle> {
  const {name: subject, still} = spec;
  let frames: FramePacer | undefined;
  const shell = openSceneShell({
    subject,
    env,
    box,
    className: 'creature-canvas',
    still: box.querySelector('img'),
    onMotionChange: () => frames?.invalidate(),
  });
  const {canvas, signal, dispose} = shell;

  try {
    // geometry has edges to smooth
    const display = shell.adopt(
      new Display(canvas, {
        pauseOutsideViewport: true,
        // by the box, never by the canvas: a display writes the size of its canvas into the inline style, and one
        // that measures its own canvas keeps the size of the first frame for good
        resizeTo: () => [box.clientWidth * (1 + 2 * MARGIN.x), box.clientHeight * (1 + 2 * MARGIN.y)],
        maxPixelRatio: 2,
        antialias: true,
      }),
    );
    const parts = new DemoParts(display);
    const stage = parts.keep(
      new Stage2D(
        new ParallaxProjection('xy|bottom-left', {
          fit: 'contain',
          width: still.width * (1 + 2 * MARGIN.x),
          height: still.height * (1 + 2 * MARGIN.y),
          distanceToProjectionPlane: DISTANCE,
          near: 5,
          far: 100,
        }),
      ),
    );
    const sr = parts.keep(new StageRenderer().setClearColor(new Color(0x000000), 0).add(stage));

    await display.start();
    if (shell.isDisposed) return {dispose};
    const creature = await loadCreature(spec, parts, display.renderer!);
    if (shell.isDisposed) return {dispose};
    creature.group.position.y = -still.middle;
    stage.scene.add(creature.group);

    // --- the clips -----------------------------------------------------------------------------------

    const mixer = new AnimationMixer(creature.model);
    parts.onDispose(() => mixer.uncacheRoot(creature.model));
    const action = (name: string) => {
      const clip = creature.clips.find((c) => c.name === name);
      if (!clip) throw new Error(`${subject}: ${subject}.glb has no clip "${name}"`);
      return mixer.clipAction(clip);
    };
    const idle = action('idle');
    const boo = action('boo');
    boo.setLoop(LoopOnce, 1);
    // out of the pose of the still
    if (shell.motion) idle.play().fadeIn(1.2);

    let clock = 0;
    let booAt = Number.NEGATIVE_INFINITY;
    let isBoo = false;
    const jump = () => {
      if (!shell.motion || isBoo) return;
      isBoo = true;
      booAt = clock;
      boo.reset().fadeIn(0.08).play();
      idle.fadeOut(0.08);
      creature.setMood('boo', clock);
      frames?.invalidate();
    };
    const settle = () => {
      isBoo = false;
      idle.reset().fadeIn(CROSSFADE).play();
      boo.fadeOut(CROSSFADE);
      creature.setMood('idle', clock);
    };

    // --- the pointer ---------------------------------------------------------------------------------

    const pointer = {x: 0, y: 0, at: Number.NEGATIVE_INFINITY, isThere: false};
    const lead = ({clientX, clientY}: PointerEvent) => Object.assign(pointer, {x: clientX, y: clientY, at: clock, isThere: true});
    const letGo = () => (pointer.isThere = false);
    window.addEventListener('pointermove', lead, {passive: true, signal});
    // a finger that is lifted, or taken by the browser to scroll, leads no more; a mouse leaves the window
    window.addEventListener('pointerup', ({pointerType}) => pointerType !== 'mouse' && letGo(), {signal});
    window.addEventListener('pointercancel', letGo, {signal});
    document.documentElement.addEventListener('pointerleave', letGo, {signal});
    // the box takes the click, as the canvas reaches over the links of the page, and of the box an ellipse
    // about the figure
    const isOnFigure = ({clientX, clientY}: MouseEvent) => {
      const {left, top, width, height} = box.getBoundingClientRect();
      return Math.hypot((clientX - left) / width - 0.5, (clientY - top) / height - 0.5) < 0.48;
    };
    const poke = (event: MouseEvent) => {
      // one that cannot jump, and a click for a new tab, leave a link around the box to itself
      if (!shell.motion || event.ctrlKey || event.metaKey || event.shiftKey || !isOnFigure(event)) return;
      event.preventDefault();
      jump();
    };
    box.addEventListener('click', poke, {signal});
    box.addEventListener('pointermove', (event) => (box.style.cursor = isOnFigure(event) ? 'pointer' : ''), {signal});

    // --- the frame loop ------------------------------------------------------------------------------

    /** Where a pointer is from the middle of the box, -1 to 1 over half a window; 0 without one. */
    const lean = (at: number, from: number, size: number, view: number) =>
      pointer.isThere ? Math.max(-1, Math.min(1, (at - from - size / 2) / (view / 2))) : 0;
    const camera = {x: 0, y: 0};
    const gaze: Gaze = {x: 0, y: 0};
    const target: Gaze = {x: 0, y: 0};
    const pose = {gazeX: 0, gazeY: 0, pupil: 1};
    const eye = new Vector3();

    const look = (now: number) => {
      if (isBoo) return Object.assign(target, {x: 0, y: 0});
      if (now - pointer.at > WATCH || !stage.camera) return wanderingGaze(now, target);
      const rect = canvas.getBoundingClientRect();
      creature.eye(eye).project(stage.camera);
      return gazeAt(
        pointer.x - (rect.left + ((eye.x + 1) / 2) * rect.width),
        rect.top + ((1 - eye.y) / 2) * rect.height - pointer.y,
        REACH,
        target,
      );
    };

    frames = parts.keep(new FramePacer(display));
    frames.onFrame(({now, deltaTime}) => {
      clock = now;
      if (!shell.motion) {
        // as it was painted
        mixer.stopAllAction();
        isBoo = false;
        Object.assign(camera, {x: 0, y: 0});
        Object.assign(pose, {gazeX: 0, gazeY: 0, pupil: 1});
        return false;
      }
      if (!idle.isRunning() && !isBoo) idle.reset().fadeIn(1.2).play();
      if (isBoo && now - booAt >= BOO_SECONDS - CROSSFADE) settle();
      mixer.update(deltaTime);

      const share = (seconds: number) => 1 - Math.exp(-deltaTime / seconds);
      const {left, top, width, height} = box.getBoundingClientRect();
      const x = lean(pointer.x, left, width, window.innerWidth) * LEAN.x + Math.sin(now * 0.5) * SWAY.x;
      const y = -lean(pointer.y, top, height, window.innerHeight) * LEAN.y + Math.sin(now * 0.37 + 1) * SWAY.y;
      const moving = Math.abs(x - camera.x) + Math.abs(y - camera.y) > 1.2;
      camera.x += (x - camera.x) * share(FOLLOW.camera);
      camera.y += (y - camera.y) * share(FOLLOW.camera);
      const at = look(now);
      gaze.x += (at.x - gaze.x) * share(FOLLOW.eye);
      gaze.y += (at.y - gaze.y) * share(FOLLOW.eye);
      pose.gazeX = gaze.x;
      pose.gazeY = gaze.y;
      // it breathes
      const wide = isBoo ? spec.booPupil : 1 + 0.07 * Math.sin(now * 1.3);
      pose.pupil += (wide - pose.pupil) * share(FOLLOW.pupil);
      return isBoo || moving || 'steady';
    });

    display.onRenderFrame((frame) => {
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      if (frames!.shouldDraw(frame)) {
        stage.camera?.position.set(camera.x, camera.y, DISTANCE);
        stage.camera?.lookAt(0, 0, 0);
        creature.update(shell.motion ? frame.now : 0, shell.motion, frame.pixelRatio, pose);
        sr.renderTo(frame.renderer);
        // the first frame is on the canvas: the still goes in the same frame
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
