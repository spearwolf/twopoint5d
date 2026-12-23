// The horde of the landing page: critters hopping along the top edge of every element with a
// `data-ledge` (critterCrowd.ts draws them, hordeTracks.ts says where they are). A click on one breaks
// it up, and it hops in anew from the edge of the page.
//
// One canvas over the whole page draws them all. No pointer hits it: the listeners on the document ask
// whether a critter is under the pointer, and everything else on the page works as without it. It is
// not `position: fixed`: it sits absolutely in the page, the height of the view and a margin above and
// below, so the browser scrolls it with the content — a fling on a phone scrolls off the main thread, and a fixed canvas
// whose camera followed `scrollY` would trail it. When the view nears an edge of the canvas, the
// canvas jumps to the scroll position (canvasWindow()), and the frame that moves it draws the
// scene for its new place. An orthographic view maps one unit to one CSS pixel: the sprites live
// in page coordinates, `y` negated, and a group shifts them into the window of the canvas.
import {Display, FramePacer, OrthographicProjection, Stage2D, StageRenderer} from '@spearwolf/twopoint5d';
import {Color, Group} from 'three/webgpu';
import {DemoParts} from '~demos/utils/demoParts';
import {CritterCrowd, loadCritterArt, type Member} from './critterCrowd.js';
import {canvasWindow, type Hopper, hordeOn, type Ledge, parseLedge} from './hordeTracks.js';
import type {SceneEnv, SceneHandle} from './sceneHost.js';
import {openSceneShell} from './sceneShell.js';

const SUBJECT = 'horde';

// seeded, so the horde is the same on every visit
const SEED = 7;

// the class on the root element while the mouse is on a critter (landing.css)
const ON_CRITTER = 'on-critter';

// How far beyond its ledge the critters may be on screen. A critter rises above its ground
// line by its hop and its own height, up to 150 + 32 pixels above the top of a ledge still below
// the view; a shadow reaches a few pixels below the bottom of a ledge already above it. The root
// of the observer reaches that far beyond the view
const ROOM = {above: 32, below: 200} as const;

/**
 * Mounts the horde over `body` (the contract of `sceneHost.ts`, which hands the key `horde` the
 * body and restores no still for it): a layer over the whole page with the canvas in it. Rejects —
 * having taken down what it built — when the display cannot start, an asset does not load or a
 * `data-ledge` cannot be read.
 */
export async function mount(body: HTMLElement, env: SceneEnv): Promise<SceneHandle> {
  const layer = document.createElement('div');
  layer.className = 'horde-layer';
  layer.setAttribute('aria-hidden', 'true');

  let frames: FramePacer | undefined;
  const shell = openSceneShell({
    subject: SUBJECT,
    env,
    box: body,
    container: layer,
    className: 'horde-canvas',
    still: null,
    onMotionChange: () => frames?.invalidate(),
  });
  const {canvas, signal, dispose} = shell;

  // what the observers of this scene watch; they go before the display, with the listeners
  const observers: {disconnect(): void}[] = [];
  signal.addEventListener('abort', () => {
    for (const observer of observers) observer.disconnect();
  });

  try {
    const ledges = new Map<HTMLElement, Ledge>();
    for (const element of document.querySelectorAll<HTMLElement>('[data-ledge]')) {
      ledges.set(element, parseLedge(element.dataset['ledge']!));
    }

    // --- the window of the canvas ------------------------------------------------------------------

    // The canvas is two views tall: the view and half a view above and below. A phone's URL bar that
    // comes and goes changes the height of the view by a few dozen pixels; the canvas keeps its size
    // through that — a new size clears it and costs a new buffer — and the margin is what the view
    // leaves of it, so canvasWindow() stays exact. Only a new width, or a view that leaves less than
    // a quarter view of margin or more than a whole one, sizes the canvas anew.
    let width = 0;
    let height = 0;
    let viewH = 0;
    let margin = 0;
    // the top of the canvas in the page: where it stands, and where the next frame moves it
    let top: number | undefined;
    let nextTop = 0;

    const place = () => {
      viewH = window.innerHeight;
      const pageWidth = layer.clientWidth;
      if (pageWidth !== width || height < 1.5 * viewH || height > 3 * viewH) {
        width = pageWidth;
        height = 2 * viewH;
      }
      margin = (height - viewH) / 2;
      nextTop = Math.round(canvasWindow(window.scrollY, viewH, margin, top));
    };
    place();
    window.addEventListener('scroll', place, {passive: true, signal});
    window.addEventListener('resize', place, {passive: true, signal});

    // The display measures the canvas by the size worked out above. No pauseOutsideViewport: the
    // canvas follows the view, so whether it intersects the viewport says nothing of the critters —
    // and a canvas left behind by a fast fling would pause the very display that has to move it.
    // The pause hangs on the ledges instead, see below. One buffer pixel per CSS pixel: the art is
    // drawn at whole zooms of CSS pixels, and the browser scales the buffer up, pixelated
    const display = shell.adopt(new Display(canvas, {maxPixelRatio: 1, resizeTo: () => [width, height]}));
    display.styleImageRendering = 'pixelated';
    const renderer = display.renderer!;

    // what is built from here goes with the display, the last kept first
    const parts = new DemoParts(display);

    const stage = parts.keep(new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1})));
    // a transparent clear: the page shows everywhere but on the critters and their shadows
    const sr = parts.keep(new StageRenderer().setClearColor(new Color(0x000000), 0).add(stage));
    // the page in the view of the stage: x from the left edge of the canvas, y up from its top
    const world = new Group();
    stage.scene.add(world);

    const [art] = await Promise.all([loadCritterArt(parts, renderer), display.start()]);
    if (shell.isDisposed) return {dispose};

    // --- the critters ------------------------------------------------------------------------------

    /** The horde of every ledge, where the layout of the page has the ledges now. */
    const gather = (): Hopper[] => {
      const pageWidth = document.documentElement.clientWidth;
      return Array.from(ledges).flatMap(([element, ledge], i) =>
        hordeOn(ledge, element.getBoundingClientRect().top + window.scrollY, pageWidth, SEED + i),
      );
    };

    const crowd = new CritterCrowd(parts, art, gather().length);
    world.add(crowd.group);

    /** Reads where the ledges are and lets the horde in anew, the same for the same page. */
    const readLayout = () => {
      crowd.enter(gather());
      frames?.invalidate();
    };
    readLayout();

    // --- the pointer -------------------------------------------------------------------------------

    /** The critter in front of all others under a pointer, unless something above the horde is there: the register. */
    const critterUnder = ({clientX, clientY, target, pointerType}: PointerEvent): Member | undefined => {
      if (target instanceof Element && target.closest('.edge')) return undefined;
      return crowd.memberAt(clientX + window.scrollX, clientY + window.scrollY, pointerType !== 'mouse');
    };

    const {classList} = document.documentElement;
    const breakUp = (critter: Member) => {
      crowd.breakUp(critter);
      frames?.invalidate();
    };

    // the critter the press went down on: the click that ends the press is its own, and not that of the
    // link under it. A mouse hits as it goes down, before the critter has hopped on; a finger may be
    // about to scroll, and hits with the click
    let pressed: Member | undefined;
    const listen = {capture: true, signal} as const;
    document.addEventListener(
      'pointerdown',
      (event) => {
        pressed = event.isPrimary && event.button === 0 ? critterUnder(event) : undefined;
        if (pressed && event.pointerType === 'mouse') breakUp(pressed);
      },
      listen,
    );
    // no text selected and no link dragged along by a hit
    document.addEventListener('mousedown', (event) => pressed && event.preventDefault(), listen);
    document.addEventListener(
      'click',
      (event) => {
        // a click of the keyboard or of a script, which no press came before, has a detail of 0
        if (!pressed || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
        breakUp(pressed);
        pressed = undefined;
      },
      listen,
    );

    // where the mouse was last: the critters hop under it as it rests, so every frame looks again
    let mouse: PointerEvent | undefined;
    document.addEventListener('pointermove', (event) => (mouse = event.pointerType === 'mouse' ? event : undefined), {
      passive: true,
      signal,
    });
    document.documentElement.addEventListener('pointerleave', () => (mouse = undefined), {signal});
    signal.addEventListener('abort', () => classList.remove(ON_CRITTER));

    // --- the frame loop ----------------------------------------------------------------------------

    frames = parts.keep(new FramePacer(display));
    frames.onFrame(({now}) => {
      const motion = shell.motion;
      const changed = crowd.pose(now, motion);
      classList.toggle(ON_CRITTER, mouse !== undefined && critterUnder(mouse) !== undefined);
      // the hops run on and on; standing, a critter changes only as it blinks
      return motion ? 'steady' : changed;
    });

    display.onRenderFrame((frame) => {
      // the canvas moves in the frame that draws the scene for its new place: both reach the screen together
      const moved = nextTop !== top;
      if (moved) {
        top = nextTop;
        canvas.style.top = `${top}px`;
      }
      sr.resize(frame.width, frame.height, frame.pixelRatio);
      sr.updateFrame(frame.now, frame.deltaTime, frame.frameNo);
      world.position.set(-stage.width / 2, top! + stage.height / 2, 0);
      if (frames!.shouldDraw(frame, moved)) {
        crowd.update();
        sr.renderTo(frame.renderer);
      }
    });

    // --- the layout and the pause ------------------------------------------------------------------

    // a reflow — a font swapped in, a turned phone, a resized window — moves the ledges
    const resizes = new ResizeObserver(() => readLayout());
    resizes.observe(document.body);
    observers.push(resizes);
    void document.fonts.ready.then(() => {
      if (!shell.isDisposed) readLayout();
    });

    // nothing to draw while no ledge, with the room of its hops, is in view
    const inView = new Set<Element>();
    const views = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inView.add(entry.target);
          else inView.delete(entry.target);
        }
        display.pause = inView.size === 0;
        // no frame looks for a critter under the mouse then
        if (display.pause) classList.remove(ON_CRITTER);
      },
      {rootMargin: `${ROOM.above}px 0px ${ROOM.below}px 0px`},
    );
    for (const element of ledges.keys()) views.observe(element);
    observers.push(views);

    frames.invalidate();
    return {dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
