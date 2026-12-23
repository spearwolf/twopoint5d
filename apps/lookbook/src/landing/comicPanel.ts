// The comic panel of the landing page: a horde hopping across the magenta ground, cut off by the frame,
// and one critter at four times its size in front of it, wobbling and blinking — the one that speaks.
// Both are the critters of critterCrowd.ts; a click breaks one up.
//
// The panel hangs crooked. The canvas is turned back by CSS (landing.css, .comic-canvas), so the pixels of
// the art stay upright and square, and reaches MARGIN beyond the panel on every side, which cuts it off;
// the ground lines lean by TILT instead. The scene clears transparent: the sky and the ground are CSS.
//
// The horde lies further back than the critter, and so slips less, and the other way, as the mouse leans
// the section (lean.ts).
import {animationFrameAt, Display, FramePacer, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Color, Group} from 'three/webgpu';
import {DemoParts} from '~demos/utils/demoParts';
import {CRITTER, CritterCrowd, critterMeshes, isOnCritter, loadCritterArt, type Member, SHADOW} from './critterCrowd.js';
import {critterTimeline} from './critterTimeline.js';
import {glitchAfter, type Hopper, hordeOn, shadowOf} from './hordeTracks.js';
import type {SceneEnv, SceneHandle} from './sceneHost.js';
import {openSceneShell} from './sceneShell.js';

const SUBJECT = 'comicPanel';

// how far the canvas reaches beyond the panel on every side, and how far the panel is turned: both as in
// landing.css
const MARGIN = 20;
const TILT = Math.tan((2 * Math.PI) / 180);
// the ground, as a share of the height of the panel, as in landing.css
const GROUND = 0.46;

// the rows of the horde: how far each is below the horizon, as a share of the ground. A row is as deep as
// a ledge of the page, so they run into one another
const ROWS = [0.04, 0.2, 0.36] as const;
// a row is more crowded than a ledge of the page and hops as high as fits below the bubble
const ROW = {crowd: 60, height: 34, leftwards: false} as const;
const SEED = 23;

// the critter in front: how far its middle is from the left edge of the panel, and its feet from the bottom
const FRONT = {left: 84, bottom: 26} as const;
/** its size: four times the art, three times in the small panel of a phone */
const frontZoom = (panelWidth: number): number => (panelWidth < 400 ? 3 : 4);

// how far each layer slips at a full lean, in CSS px
const SLIP = {horde: 10, front: -14} as const;

/**
 * Mounts the comic panel into `box` (the contract of `sceneHost.ts`): a canvas of its own over the still,
 * which it hides once the first frame is drawn. Rejects — having taken down what it built — when the
 * display cannot start or an asset does not load.
 */
export async function mount(box: HTMLElement, env: SceneEnv): Promise<SceneHandle> {
  let frames: FramePacer | undefined;
  const shell = openSceneShell({
    subject: SUBJECT,
    env,
    box,
    className: 'comic-canvas',
    still: box.querySelector('img'),
    onMotionChange: () => frames?.invalidate(),
  });
  const {canvas, signal, dispose} = shell;

  try {
    const display = shell.adopt(
      new Display(canvas, {
        pauseOutsideViewport: true,
        maxPixelRatio: 1,
        // measured by its layout: the bounding box of the turned panel is larger than the panel
        resizeTo: () => [box.clientWidth + 2 * MARGIN, box.clientHeight + 2 * MARGIN],
      }),
    );
    display.styleImageRendering = 'pixelated';

    // what is built from here goes with the display, the last kept first
    const parts = new DemoParts(display);
    const stage = parts.keep(new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1})));
    const sr = parts.keep(new StageRenderer().setClearColor(new Color(0x000000), 0).add(stage));

    const [art] = await Promise.all([loadCritterArt(parts, display.renderer!), display.start()]);
    if (shell.isDisposed) return {dispose};

    // --- the horde and the critter in front ----------------------------------------------------------

    const crowd = new CritterCrowd(parts, art, 100);
    stage.scene.add(crowd.group);

    const front = new Group();
    // over the whole horde
    front.renderOrder = 1;
    stage.scene.add(front);
    const zoom = frontZoom(box.clientWidth);
    const {critters, shadows} = critterMeshes(parts, art, front, 1, zoom);
    // the green one: row 0 of the palette, which a new sprite has
    const speaker = critters.createSprite()!;
    speaker.setSize(CRITTER * zoom, CRITTER * zoom);
    const speakerShadow = shadows.createSprite()!;
    speakerShadow.setSize(SHADOW.width * zoom, SHADOW.height * zoom);
    const frameAt = critterTimeline(art.wobble, art.blink, (tag) => tag.frames);
    const open = art.blink.frames[animationFrameAt(art.blink, 0)]!;
    let speakerFrame = open;
    speaker.setFrame(open);
    let speakerHit: Member['hit'];

    // where the feet of the speaker are, in px from the top left corner of the canvas
    const feet = {x: MARGIN + FRONT.left, y: 0};
    let laidOut = {width: 0, height: 0};
    const layout = (width: number, height: number) => {
      laidOut = {width, height};
      const panel = height - 2 * MARGIN;
      const ground = panel * GROUND;
      const horizon = height - MARGIN - ground;
      // the ground lines lean with the panel, to the right and up
      const lean = ({track, ...hopper}: Hopper): Hopper => ({
        ...hopper,
        track: {...track, points: track.points.map(({x, y}) => ({x, y: y - (x - width / 2) * TILT}))},
      });
      crowd.enter(ROWS.flatMap((row, i) => hordeOn(ROW, horizon + row * ground, width, SEED + i)).map(lean));
      feet.y = Math.round(height - MARGIN - FRONT.bottom - (feet.x - width / 2) * TILT);
      speaker.setPosition(feet.x, -feet.y, 0);
      speakerShadow.setPosition(feet.x, -(feet.y + SHADOW.below * zoom), 0);
    };

    // --- the pointer ---------------------------------------------------------------------------------

    // the canvas hangs upright in the end, so its box on the screen is the canvas itself
    const under = ({clientX, clientY, pointerType}: PointerEvent): 'speaker' | Member | undefined => {
      const {left, top} = canvas.getBoundingClientRect();
      const x = clientX - left;
      const y = clientY - top;
      const touch = pointerType !== 'mouse';
      if (isOnCritter(x - front.userData['slipX'], y - front.userData['slipY'], feet.x, feet.y, CRITTER * zoom, touch)) {
        return speakerHit ? undefined : 'speaker';
      }
      const {slipX, slipY} = crowd.group.userData;
      return crowd.memberAt(x - slipX, y - slipY, touch);
    };
    const press = (event: PointerEvent) => {
      const critter = under(event);
      if (!critter) return;
      if (critter === 'speaker') speakerHit = crowd.hitNow();
      else crowd.breakUp(critter);
      frames?.invalidate();
    };
    // a mouse hits as it goes down, before the critter has hopped on; a finger may be about to scroll, and
    // hits with the click, as in horde.ts
    canvas.addEventListener('pointerdown', (event) => event.pointerType === 'mouse' && event.button === 0 && press(event), {
      signal,
    });
    canvas.addEventListener('click', (event) => (event as PointerEvent).pointerType !== 'mouse' && press(event as PointerEvent), {
      signal,
    });
    canvas.addEventListener('pointermove', (event) => (canvas.style.cursor = under(event) ? 'pointer' : ''), {signal});

    // --- the frame loop ------------------------------------------------------------------------------

    const leanOf = getComputedStyle(box);
    /** Slips a layer by the lean of the section, on whole pixels, and puts it into the view of the stage. */
    const slip = (group: Group, by: number, leanX: number, leanY: number): boolean => {
      const slipX = Math.round(leanX * by);
      const slipY = Math.round(leanY * by * 0.7);
      const moved = group.userData['slipX'] !== slipX || group.userData['slipY'] !== slipY;
      Object.assign(group.userData, {slipX, slipY});
      group.position.set(slipX - stage.width / 2, stage.height / 2 - slipY, 0);
      return moved;
    };
    const place = (): boolean => {
      const [x, y] = shell.motion
        ? [Number(leanOf.getPropertyValue('--lean-x')) || 0, Number(leanOf.getPropertyValue('--lean-y')) || 0]
        : [0, 0];
      const horde = slip(crowd.group, SLIP.horde, x, y);
      return slip(front, SLIP.front, x, y) || horde;
    };

    frames = parts.keep(new FramePacer(display));
    frames.onFrame(({now}) => {
      const {motion} = shell;
      let changed = crowd.pose(now, motion);
      const frame = frameAt(now, motion);
      if (frame !== speakerFrame) {
        speakerFrame = frame;
        speaker.setFrame(frame);
        changed = true;
      }
      if (speakerHit && now >= speakerHit.backAt) speakerHit = undefined;
      const glitch = speakerHit ? (motion ? glitchAfter(now - speakerHit.at) : 1) : 0;
      if (glitch !== speaker.glitch) {
        speaker.glitch = glitch;
        changed = true;
      }
      speakerShadow.a = shadowOf(0).opacity * (1 - glitch);
      critters.setUniform('time', now);
      return motion ? 'steady' : changed;
    });

    display.onRenderFrame((frame) => {
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      if (stage.width !== laidOut.width || stage.height !== laidOut.height) {
        layout(stage.width, stage.height);
        crowd.pose(frame.now, shell.motion);
        frames!.invalidate();
      }
      if (frames!.shouldDraw(frame, place())) {
        crowd.update();
        critters.update();
        shadows.update();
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
